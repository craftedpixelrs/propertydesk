import { beforeEach, describe, expect, test, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  projectStep: {
    findUnique: vi.fn(),
  },
  projectStepDependency: {
    create: vi.fn(),
    delete: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
  },
}));

vi.mock("@/server/db/prisma", () => ({ prisma: prismaMock }));

import { addStepDependency } from "./dependencies.service";
import { DomainError } from "@/lib/errors";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("addStepDependency", () => {
  test("odbija self-loop", async () => {
    await expect(
      addStepDependency({
        organizationId: "org1",
        projectId: "p1",
        predecessorStepId: "s1",
        successorStepId: "s1",
      }),
    ).rejects.toBeInstanceOf(DomainError);
  });

  test("odbija zavisnost između koraka iz različitih projekata", async () => {
    prismaMock.projectStep.findUnique
      .mockResolvedValueOnce({ projectId: "pA", organizationId: "org1" })
      .mockResolvedValueOnce({ projectId: "pB", organizationId: "org1" });

    await expect(
      addStepDependency({
        organizationId: "org1",
        projectId: "pA",
        predecessorStepId: "s1",
        successorStepId: "s2",
      }),
    ).rejects.toMatchObject({ message: expect.stringMatching(/istog projekta/i) });
  });

  test("odbija cross-organization zavisnost", async () => {
    prismaMock.projectStep.findUnique
      .mockResolvedValueOnce({ projectId: "p1", organizationId: "org1" })
      .mockResolvedValueOnce({ projectId: "p1", organizationId: "org2" });

    await expect(
      addStepDependency({
        organizationId: "org1",
        projectId: "p1",
        predecessorStepId: "s1",
        successorStepId: "s2",
      }),
    ).rejects.toMatchObject({ message: expect.stringMatching(/organizaciji/i) });
  });

  test("odbija zavisnost koja bi stvorila ciklus", async () => {
    // Postojeća zavisnost: s2 → s1. Dodajemo s1 → s2, što pravi ciklus.
    prismaMock.projectStep.findUnique
      .mockResolvedValueOnce({ projectId: "p1", organizationId: "org1" })
      .mockResolvedValueOnce({ projectId: "p1", organizationId: "org1" });
    prismaMock.projectStepDependency.findMany.mockResolvedValueOnce([
      { predecessorStepId: "s2", successorStepId: "s1" },
    ]);

    await expect(
      addStepDependency({
        organizationId: "org1",
        projectId: "p1",
        predecessorStepId: "s1",
        successorStepId: "s2",
      }),
    ).rejects.toMatchObject({ message: expect.stringMatching(/ciklus/i) });
  });

  test("uspeva kada ne postoji ciklus", async () => {
    prismaMock.projectStep.findUnique
      .mockResolvedValueOnce({ projectId: "p1", organizationId: "org1" })
      .mockResolvedValueOnce({ projectId: "p1", organizationId: "org1" });
    prismaMock.projectStepDependency.findMany.mockResolvedValueOnce([]);
    prismaMock.projectStepDependency.create.mockResolvedValueOnce({ id: "dep1" });

    const id = await addStepDependency({
      organizationId: "org1",
      projectId: "p1",
      predecessorStepId: "s1",
      successorStepId: "s2",
    });

    expect(id).toBe("dep1");
    expect(prismaMock.projectStepDependency.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        organizationId: "org1",
        projectId: "p1",
        predecessorStepId: "s1",
        successorStepId: "s2",
        kind: "FINISH_TO_START",
        lagDays: 0,
      }),
    });
  });
});
