import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  project: { findFirst: vi.fn() },
  projectStep: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    aggregate: vi.fn(),
  },
  projectStepItem: {
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    aggregate: vi.fn(),
  },
  document: { groupBy: vi.fn() },
  building: { findFirst: vi.fn() },
  user: { findFirst: vi.fn() },
  sale: { findMany: vi.fn() },
  projectPhase: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    createMany: vi.fn(),
  },
  $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(txMock)),
}));

const txMock = vi.hoisted(() => ({
  projectStep: { create: vi.fn() },
  projectStepItem: { create: vi.fn() },
}));

vi.mock("@/server/db/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/server/audit/audit", () => ({ recordAudit: vi.fn() }));

import {
  listProjectSteps,
  startProjectProcess,
  updateProjectStep,
  loadProjectProcessSummary,
} from "./process.service";

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.project.findFirst.mockResolvedValue({ id: "p1" });
  prismaMock.document.groupBy.mockResolvedValue([]);
  prismaMock.sale.findMany.mockResolvedValue([]);
  prismaMock.projectPhase.findMany.mockResolvedValue([]);
  prismaMock.projectPhase.findFirst.mockResolvedValue(null);
  prismaMock.projectPhase.createMany.mockResolvedValue({ count: 5 });
  txMock.projectStep.create.mockImplementation(async ({ data }) => ({
    id: `step-${data.templateKey ?? Math.random().toString(36).slice(2, 7)}`,
    ...data,
  }));
  txMock.projectStepItem.create.mockResolvedValue({ id: "item-x" });
});

describe("listProjectSteps", () => {
  it("returns an empty summary when no steps exist", async () => {
    prismaMock.projectStep.findMany.mockResolvedValue([]);
    const out = await listProjectSteps({
      organizationId: "org-1",
      projectId: "p1",
    });
    expect(out.started).toBe(false);
    expect(out.steps).toEqual([]);
    expect(out.totalSteps).toBe(0);
    expect(out.completedSteps).toBe(0);
    expect(out.progress).toBe(0);
  });

  it("computes parent status from children (parent's own status ignored)", async () => {
    prismaMock.projectStep.findMany.mockResolvedValue([
      {
        id: "parent",
        parentId: null,
        templateKey: "land",
        name: "land",
        description: null,
        sortOrder: 0,
        status: "NOT_STARTED",
        dueDate: null,
        startedAt: null,
        completedAt: null,
        assignedUserId: null,
        buildingId: null,
        decisionNumber: null,
        decisionIssuer: null,
        decisionDate: null,
        decisionValidUntil: null,
        notes: null,
        updatedAt: new Date(),
        version: 0,
        assignedUser: null,
        building: null,
        items: [],
      },
      {
        id: "child-a",
        parentId: "parent",
        templateKey: "land.contracts",
        name: "land.contracts",
        description: null,
        sortOrder: 0,
        status: "COMPLETED",
        dueDate: null,
        startedAt: null,
        completedAt: null,
        assignedUserId: null,
        buildingId: null,
        decisionNumber: null,
        decisionIssuer: null,
        decisionDate: null,
        decisionValidUntil: null,
        notes: null,
        updatedAt: new Date(),
        version: 0,
        assignedUser: null,
        building: null,
        items: [],
      },
      {
        id: "child-b",
        parentId: "parent",
        templateKey: "land.payments",
        name: "land.payments",
        description: null,
        sortOrder: 1,
        status: "IN_PROGRESS",
        dueDate: null,
        startedAt: null,
        completedAt: null,
        assignedUserId: null,
        buildingId: null,
        decisionNumber: null,
        decisionIssuer: null,
        decisionDate: null,
        decisionValidUntil: null,
        notes: null,
        updatedAt: new Date(),
        version: 0,
        assignedUser: null,
        building: null,
        items: [],
      },
    ]);
    const out = await listProjectSteps({
      organizationId: "org-1",
      projectId: "p1",
    });
    expect(out.steps[0]?.effectiveStatus).toBe("IN_PROGRESS");
    expect(out.steps[0]?.status).toBe("NOT_STARTED");
    expect(out.steps[0]?.hasChildren).toBe(true);
    expect(out.steps[0]?.children).toHaveLength(2);
  });
});

describe("startProjectProcess", () => {
  it("creates the full template on an empty project", async () => {
    prismaMock.projectStep.findMany
      .mockResolvedValueOnce([])
      // listProjectSteps call after the transaction — doesn't matter here
      .mockResolvedValueOnce([]);
    const out = await startProjectProcess({
      organizationId: "org-1",
      projectId: "p1",
      actorUserId: "u1",
    });
    expect(out.started).toBe(false); // final load is mocked empty
    // Top-level + substeps = 19 + 18 = 37 creations
    // (land 5, permit-report 5, sales 4, utilities 4).
    expect(txMock.projectStep.create).toHaveBeenCalledTimes(37);
  });

  it("does not duplicate steps when started a second time", async () => {
    prismaMock.projectStep.findMany
      .mockResolvedValueOnce(
        [
          "land",
          "location-conditions",
          "pgd",
          "building-permit",
          "pzi",
          "permit-report",
          "works",
          "sales",
          "address-parcels",
          "utilities",
          "etaziranje",
          "credit-docs",
          "energy-certificate",
          "final-contracts",
          "technical-acceptance",
          "manager-contract",
          "handover-minutes",
          "use-permit",
          "clauses",
          "land.contracts",
          "land.payments",
          "land.mortgages",
          "land.taxes",
          "land.utilities-off",
          "permit-report.insurance",
          "permit-report.contractors",
          "permit-report.site-utilities",
          "permit-report.road-occupation",
          "permit-report.supervision",
          "sales.commercial-plans",
          "sales.website",
          "sales.marketing",
          "sales.pre-contracts",
          "utilities.eps",
          "utilities.gas",
          "utilities.water",
          "utilities.heating",
        ].map((k, i) => ({ templateKey: k, id: `s-${i}` })),
      )
      .mockResolvedValueOnce([]);
    await startProjectProcess({
      organizationId: "org-1",
      projectId: "p1",
      actorUserId: "u1",
    });
    expect(txMock.projectStep.create).not.toHaveBeenCalled();
  });
});

describe("updateProjectStep", () => {
  it("blocks status writes on a parent with children", async () => {
    prismaMock.projectStep.findFirst.mockResolvedValue({
      id: "s1",
      projectId: "p1",
      parentId: null,
      version: 0,
      // `templateKey: "land"` svrstava korak u `phase-1`, koja je po
      // podrazumevanom stanju otvorena; tako se blokada testira stvarno
      // na proveri „korak sa podkoracima“, a ne na fazi.
      templateKey: "land",
      phaseKey: "phase-1",
      parent: null,
      children: [{ id: "c1" }],
    });
    await expect(
      updateProjectStep({
        organizationId: "org-1",
        stepId: "s1",
        actorUserId: "u1",
        version: 0,
        patch: { status: "COMPLETED" },
      }),
    ).rejects.toThrow(/podkoracima/);
  });

  it("rejects stale versions", async () => {
    prismaMock.projectStep.findFirst.mockResolvedValue({
      id: "s1",
      projectId: "p1",
      parentId: null,
      version: 2,
      templateKey: "land",
      phaseKey: "phase-1",
      parent: null,
      children: [],
    });
    await expect(
      updateProjectStep({
        organizationId: "org-1",
        stepId: "s1",
        actorUserId: "u1",
        version: 1,
        patch: { notes: "hi" },
      }),
    ).rejects.toThrow(/međuvremenu/);
  });
});

describe("loadProjectProcessSummary", () => {
  it("picks the first IN_PROGRESS step as the current step", async () => {
    const now = new Date();
    prismaMock.projectStep.findMany.mockResolvedValue([
      {
        id: "s1",
        templateKey: "land",
        name: "Kupovina lokacije",
        sortOrder: 0,
        status: "COMPLETED",
        dueDate: null,
        children: [],
      },
      {
        id: "s2",
        templateKey: "pgd",
        name: "PGD projekti",
        sortOrder: 1,
        status: "IN_PROGRESS",
        dueDate: new Date(now.getTime() - 86400000),
        children: [],
      },
      {
        id: "s3",
        templateKey: "pzi",
        name: "PZI projekti",
        sortOrder: 2,
        status: "NOT_STARTED",
        dueDate: null,
        children: [],
      },
    ]);
    const out = await loadProjectProcessSummary({
      organizationId: "org-1",
      projectId: "p1",
    });
    expect(out.started).toBe(true);
    expect(out.currentStepKey).toBe("pgd");
    expect(out.overdueCount).toBe(1);
    expect(out.completedSteps).toBe(1);
    expect(out.totalSteps).toBe(3);
  });

  it("returns an empty summary when no steps exist", async () => {
    prismaMock.projectStep.findMany.mockResolvedValue([]);
    const out = await loadProjectProcessSummary({
      organizationId: "org-1",
      projectId: "p1",
    });
    expect(out.started).toBe(false);
    expect(out.currentStepKey).toBeNull();
  });

  it("auto-marks `credit-docs` step as completed when every active sale has creditDocsSentAt", async () => {
    prismaMock.projectStep.findMany.mockResolvedValue([
      {
        id: "s-cd",
        templateKey: "credit-docs",
        name: "Kreditna dokumentacija",
        sortOrder: 11,
        status: "NOT_STARTED",
        dueDate: null,
        children: [],
      },
      {
        id: "s-cl",
        templateKey: "clauses",
        name: "Klauzule",
        sortOrder: 17,
        status: "NOT_STARTED",
        dueDate: null,
        children: [],
      },
    ]);
    prismaMock.sale.findMany.mockResolvedValue([
      { creditDocsSentAt: new Date(), clauseIssuedAt: null },
      { creditDocsSentAt: new Date(), clauseIssuedAt: null },
    ]);
    const out = await loadProjectProcessSummary({
      organizationId: "org-1",
      projectId: "p1",
    });
    // credit-docs je završen, klauzule su još uvek NOT_STARTED
    expect(out.completedSteps).toBe(1);
    expect(out.currentStepKey).toBe("clauses");
  });

  it("respects NOT_APPLICABLE on a step with auto-derivation", async () => {
    prismaMock.projectStep.findMany.mockResolvedValue([
      {
        id: "s-cd",
        templateKey: "credit-docs",
        name: "Kreditna dokumentacija",
        sortOrder: 11,
        status: "NOT_APPLICABLE",
        dueDate: null,
        children: [],
      },
    ]);
    prismaMock.sale.findMany.mockResolvedValue([{ creditDocsSentAt: null, clauseIssuedAt: null }]);
    const out = await loadProjectProcessSummary({
      organizationId: "org-1",
      projectId: "p1",
    });
    // NA se ne broji u ukupnu sumu aktivnih koraka
    expect(out.totalSteps).toBe(0);
    expect(out.completedSteps).toBe(0);
  });
});
