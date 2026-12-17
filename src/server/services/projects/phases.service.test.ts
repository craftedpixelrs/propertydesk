import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Jedinični testovi za potvrdu faza (`phases.service.ts`).
 *
 * Mok nam daje punu kontrolu nad stanjem svih 5 faza i blokirajućih
 * koraka, pa testovi pokrivaju:
 *   - slanje: blokira ako postoje otvoreni koraci u fazi;
 *   - slanje: blokira ako je prethodna faza još uvek `OPEN`/`SUBMITTED`;
 *   - potvrda: menja stanje u `APPROVED` i otvara sledeću fazu;
 *   - vraćanje: zahteva razlog i spušta fazu u `OPEN`;
 *   - ponovno otvaranje: spušta kasnije `SUBMITTED` faze u `OPEN`.
 */

const prismaMock = vi.hoisted(() => ({
  project: { findFirst: vi.fn(), findUnique: vi.fn() },
  projectStep: { findMany: vi.fn() },
  projectPhase: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
    createMany: vi.fn(),
  },
  organization: { findUnique: vi.fn() },
  $transaction: vi.fn(async (promises: unknown[]) => Promise.all(promises)),
}));

vi.mock("@/server/db/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/server/audit/audit", () => ({ recordAudit: vi.fn() }));
vi.mock("@/server/services/notifications.service", () => ({
  notifyMany: vi.fn(),
  notify: vi.fn(),
}));
vi.mock("@/server/services/permissions/role-overrides.service", () => ({
  ALL_ROLE_NAMES: ["INVESTOR_OWNER", "PROJECT_MANAGER"] as const,
  computeAllowedPermissionsForRole: vi.fn(async (role: string) => {
    if (role === "INVESTOR_OWNER")
      return [
        "project.phase_approve",
        "project.phase_submit",
      ];
    if (role === "PROJECT_MANAGER") return ["project.phase_submit"];
    return [];
  }),
}));
vi.mock("@/server/services/projects/process.service", () => ({
  ensureProjectPhases: vi.fn(async () => undefined),
  loadProjectPhaseStates: vi.fn(async () => new Map()),
}));

import {
  approveProjectPhase,
  reopenProjectPhase,
  returnProjectPhase,
  submitProjectPhase,
} from "./phases.service";
import { loadProjectPhaseStates } from "./process.service";
import type { ProjectPhaseState } from "@/lib/projects/process-template";

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.project.findFirst.mockResolvedValue({ id: "p1" });
  prismaMock.project.findUnique.mockResolvedValue({ name: "Demo" });
  prismaMock.projectStep.findMany.mockResolvedValue([]);
  prismaMock.projectPhase.update.mockResolvedValue({});
  prismaMock.organization.findUnique.mockResolvedValue({
    id: "org-1",
    members: [],
  });
});

function setPhaseStates(states: Record<string, ProjectPhaseState>) {
  (loadProjectPhaseStates as unknown as { mockResolvedValue: Function }).mockResolvedValue(
    new Map(Object.entries(states)),
  );
}

describe("submitProjectPhase", () => {
  it("odbija kada u fazi postoji aktivni korak", async () => {
    setPhaseStates({});
    prismaMock.projectPhase.findFirst.mockResolvedValue({
      id: "ph1",
      phaseKey: "phase-1",
      state: "OPEN",
      submittedByUserId: null,
    });
    prismaMock.projectStep.findMany.mockResolvedValue([
      {
        id: "s1",
        name: "Ugovori",
        templateKey: "land",
        phaseKey: "phase-1",
        status: "IN_PROGRESS",
        children: [],
      },
    ]);
    await expect(
      submitProjectPhase({
        organizationId: "org-1",
        projectId: "p1",
        phaseKey: "phase-1",
        actorUserId: "u-manager",
      }),
    ).rejects.toThrow(/Pre slanja faze/);
    expect(prismaMock.projectPhase.update).not.toHaveBeenCalled();
  });

  it("odbija kada je prethodna faza još uvek otvorena", async () => {
    setPhaseStates({ "phase-1": "OPEN" });
    prismaMock.projectPhase.findFirst.mockResolvedValue({
      id: "ph2",
      phaseKey: "phase-2",
      state: "OPEN",
      submittedByUserId: null,
    });
    await expect(
      submitProjectPhase({
        organizationId: "org-1",
        projectId: "p1",
        phaseKey: "phase-2",
        actorUserId: "u-manager",
      }),
    ).rejects.toThrow(/zaključana/);
  });

  it("menja stanje u SUBMITTED kada su koraci gotovi i prethodna faza potvrđena", async () => {
    setPhaseStates({ "phase-1": "APPROVED" });
    prismaMock.projectPhase.findFirst.mockResolvedValue({
      id: "ph2",
      phaseKey: "phase-2",
      state: "OPEN",
      submittedByUserId: null,
    });
    prismaMock.projectStep.findMany.mockResolvedValue([
      {
        id: "s2",
        name: "PGD",
        templateKey: "pgd",
        phaseKey: "phase-2",
        status: "COMPLETED",
        children: [],
      },
    ]);
    const out = await submitProjectPhase({
      organizationId: "org-1",
      projectId: "p1",
      phaseKey: "phase-2",
      actorUserId: "u-manager",
    });
    expect(out.state).toBe("SUBMITTED");
    expect(prismaMock.projectPhase.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ state: "SUBMITTED" }) }),
    );
  });
});

describe("approveProjectPhase", () => {
  it("odbija potvrdu dok faza nije poslata", async () => {
    prismaMock.projectPhase.findFirst.mockResolvedValue({
      id: "ph1",
      phaseKey: "phase-1",
      state: "OPEN",
      submittedByUserId: null,
    });
    await expect(
      approveProjectPhase({
        organizationId: "org-1",
        projectId: "p1",
        phaseKey: "phase-1",
        actorUserId: "u-owner",
      }),
    ).rejects.toThrow(/poslata/);
  });

  it("potvrđuje fazu koja je u stanju SUBMITTED", async () => {
    prismaMock.projectPhase.findFirst.mockResolvedValue({
      id: "ph1",
      phaseKey: "phase-1",
      state: "SUBMITTED",
      submittedByUserId: "u-manager",
    });
    await approveProjectPhase({
      organizationId: "org-1",
      projectId: "p1",
      phaseKey: "phase-1",
      actorUserId: "u-owner",
    });
    expect(prismaMock.projectPhase.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ state: "APPROVED" }) }),
    );
  });
});

describe("returnProjectPhase", () => {
  it("traži razlog", async () => {
    prismaMock.projectPhase.findFirst.mockResolvedValue({
      id: "ph1",
      phaseKey: "phase-1",
      state: "SUBMITTED",
      submittedByUserId: "u-manager",
    });
    await expect(
      returnProjectPhase({
        organizationId: "org-1",
        projectId: "p1",
        phaseKey: "phase-1",
        actorUserId: "u-owner",
        reason: "   ",
      }),
    ).rejects.toThrow(/Razlog/);
  });

  it("vraća fazu u OPEN i čuva razlog", async () => {
    prismaMock.projectPhase.findFirst.mockResolvedValue({
      id: "ph1",
      phaseKey: "phase-1",
      state: "SUBMITTED",
      submittedByUserId: "u-manager",
    });
    await returnProjectPhase({
      organizationId: "org-1",
      projectId: "p1",
      phaseKey: "phase-1",
      actorUserId: "u-owner",
      reason: "Fali rešenje",
    });
    expect(prismaMock.projectPhase.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ state: "OPEN", returnReason: "Fali rešenje" }),
      }),
    );
  });
});

describe("reopenProjectPhase", () => {
  it("odbija kada faza nije potvrđena", async () => {
    prismaMock.projectPhase.findFirst.mockResolvedValue({
      id: "ph1",
      phaseKey: "phase-1",
      state: "OPEN",
      submittedByUserId: null,
    });
    await expect(
      reopenProjectPhase({
        organizationId: "org-1",
        projectId: "p1",
        phaseKey: "phase-1",
        actorUserId: "u-owner",
        reason: "Ispravka datuma",
      }),
    ).rejects.toThrow(/potvrđenoj/);
  });

  it("spušta kasnije SUBMITTED faze u OPEN", async () => {
    prismaMock.projectPhase.findFirst.mockResolvedValue({
      id: "ph1",
      phaseKey: "phase-1",
      state: "APPROVED",
      submittedByUserId: "u-manager",
    });
    prismaMock.projectPhase.findMany.mockResolvedValue([
      { id: "ph2", phaseKey: "phase-2" },
    ]);
    const updateCalls: unknown[] = [];
    prismaMock.projectPhase.update.mockImplementation((args: unknown) => {
      updateCalls.push(args);
      return Promise.resolve({});
    });
    await reopenProjectPhase({
      organizationId: "org-1",
      projectId: "p1",
      phaseKey: "phase-1",
      actorUserId: "u-owner",
      reason: "Ispravka datuma",
    });
    expect(updateCalls.length).toBeGreaterThanOrEqual(2);
  });
});
