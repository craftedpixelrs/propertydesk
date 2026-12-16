import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

const prismaMock = vi.hoisted(() => ({
  projectStep: { findMany: vi.fn() },
  task: { create: vi.fn() },
}));

vi.mock("@/server/db/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/server/logger", () => ({ logger: { error: vi.fn() } }));

import { runProjectDeadlineReminders } from "./process-reminders";

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.projectStep.findMany.mockResolvedValue([]);
  prismaMock.task.create.mockResolvedValue({ id: "t1" });
});

describe("runProjectDeadlineReminders", () => {
  it("creates a HIGH-priority task for each upcoming step dueDate", async () => {
    const dueDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    prismaMock.projectStep.findMany
      .mockResolvedValueOnce([
        {
          id: "s1",
          organizationId: "org-1",
          projectId: "p1",
          name: "PGD",
          assignedUserId: "u-assigned",
          dueDate,
          project: { name: "Novi Beograd 42", createdByUserId: "u-owner" },
        },
      ])
      .mockResolvedValueOnce([]);

    const out = await runProjectDeadlineReminders();

    expect(out.processed).toBe(1);
    expect(out.errors).toBe(0);
    expect(prismaMock.task.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        organizationId: "org-1",
        sourceKey: "project-step-due:s1",
        title: "Rok u toku projekta · PGD",
        description: "Novi Beograd 42",
        assignedUserId: "u-assigned",
        createdByUserId: "u-assigned",
        projectId: "p1",
        dueAt: dueDate,
        priority: "HIGH",
      }),
    });
  });

  it("falls back to project createdByUserId when the step has no assignee", async () => {
    const dueDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    prismaMock.projectStep.findMany
      .mockResolvedValueOnce([
        {
          id: "s2",
          organizationId: "org-1",
          projectId: "p1",
          name: "Lokacijski uslovi",
          assignedUserId: null,
          dueDate,
          project: { name: "Projekat X", createdByUserId: "u-creator" },
        },
      ])
      .mockResolvedValueOnce([]);

    const out = await runProjectDeadlineReminders();

    expect(out.processed).toBe(1);
    expect(prismaMock.task.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        assignedUserId: "u-creator",
        createdByUserId: "u-creator",
      }),
    });
  });

  it("creates a permit-expiry task that carries the decision number", async () => {
    const expiresAt = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
    prismaMock.projectStep.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
      {
        id: "s3",
        organizationId: "org-1",
        projectId: "p1",
        name: "Građevinska dozvola",
        assignedUserId: "u-head",
        decisionNumber: "351-123/2024",
        decisionValidUntil: expiresAt,
        project: { name: "Zemun 7", createdByUserId: "u-owner" },
      },
    ]);

    const out = await runProjectDeadlineReminders();

    expect(out.processed).toBe(1);
    expect(prismaMock.task.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        sourceKey: "permit-expiry:s3",
        title: "Ističe dozvola · Građevinska dozvola",
        description: "Zemun 7 · 351-123/2024",
        assignedUserId: "u-head",
        dueAt: expiresAt,
        priority: "HIGH",
      }),
    });
  });

  it("silently ignores duplicate reminders (P2002)", async () => {
    prismaMock.projectStep.findMany
      .mockResolvedValueOnce([
        {
          id: "s1",
          organizationId: "org-1",
          projectId: "p1",
          name: "PGD",
          assignedUserId: "u-assigned",
          dueDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
          project: { name: "P", createdByUserId: "u-owner" },
        },
      ])
      .mockResolvedValueOnce([]);
    prismaMock.task.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("dup", {
        code: "P2002",
        clientVersion: "x",
      }),
    );

    const out = await runProjectDeadlineReminders();
    expect(out.processed).toBe(0);
    expect(out.errors).toBe(0);
  });

  it("skips steps with no step-level and no project-level owner", async () => {
    prismaMock.projectStep.findMany
      .mockResolvedValueOnce([
        {
          id: "s1",
          organizationId: "org-1",
          projectId: "p1",
          name: "Nepoznato",
          assignedUserId: null,
          dueDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
          project: { name: "P", createdByUserId: null },
        },
      ])
      .mockResolvedValueOnce([]);

    const out = await runProjectDeadlineReminders();
    expect(out.processed).toBe(0);
    expect(prismaMock.task.create).not.toHaveBeenCalled();
  });
});
