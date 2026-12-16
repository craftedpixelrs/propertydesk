import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  projectParty: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock("@/server/db/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/server/audit/audit", () => ({ recordAudit: vi.fn() }));

import {
  createProjectParty,
  deleteProjectParty,
  listProjectParties,
  updateProjectParty,
} from "./parties.service";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("listProjectParties", () => {
  it("filters out archived parties by default", async () => {
    prismaMock.projectParty.findMany.mockResolvedValue([]);
    await listProjectParties({ organizationId: "org-1" });
    const where = prismaMock.projectParty.findMany.mock.calls[0]![0].where;
    expect(where.archivedAt).toBeNull();
  });

  it("includes archived when explicitly asked", async () => {
    prismaMock.projectParty.findMany.mockResolvedValue([]);
    await listProjectParties({ organizationId: "org-1", includeArchived: true });
    const where = prismaMock.projectParty.findMany.mock.calls[0]![0].where;
    expect(where.archivedAt).toBeUndefined();
  });

  it("filters by kind when provided", async () => {
    prismaMock.projectParty.findMany.mockResolvedValue([]);
    await listProjectParties({ organizationId: "org-1", kind: "SELLER" });
    const where = prismaMock.projectParty.findMany.mock.calls[0]![0].where;
    expect(where.kind).toBe("SELLER");
  });
});

describe("createProjectParty", () => {
  it("rejects empty names", async () => {
    await expect(
      createProjectParty({
        organizationId: "org-1",
        actorUserId: "u1",
        name: "   ",
      }),
    ).rejects.toThrow(/obavezan/);
    expect(prismaMock.projectParty.create).not.toHaveBeenCalled();
  });

  it("defaults kind to OTHER when none is given", async () => {
    prismaMock.projectParty.create.mockResolvedValue({
      id: "pp1",
      name: "Acme",
      kind: "OTHER",
      taxId: null,
      address: null,
      email: null,
      phone: null,
      iban: null,
      notes: null,
      archivedAt: null,
      createdAt: new Date(),
    });
    const out = await createProjectParty({
      organizationId: "org-1",
      actorUserId: "u1",
      name: "Acme",
    });
    expect(out.kind).toBe("OTHER");
    expect(prismaMock.projectParty.create.mock.calls[0]![0].data.kind).toBe("OTHER");
  });

  it("rejects unknown kinds", async () => {
    await expect(
      createProjectParty({
        organizationId: "org-1",
        actorUserId: "u1",
        name: "Acme",
        kind: "BOGUS",
      }),
    ).rejects.toThrow(/Nepoznat tip/);
  });
});

describe("updateProjectParty", () => {
  it("archives by setting archivedAt and unarchives by clearing it", async () => {
    prismaMock.projectParty.findFirst.mockResolvedValue({ id: "pp1" });
    prismaMock.projectParty.update.mockResolvedValue({
      id: "pp1",
      name: "Acme",
      kind: "OTHER",
      taxId: null,
      address: null,
      email: null,
      phone: null,
      iban: null,
      notes: null,
      archivedAt: new Date(),
      createdAt: new Date(),
    });
    await updateProjectParty({
      organizationId: "org-1",
      actorUserId: "u1",
      partyId: "pp1",
      patch: { archived: true },
    });
    expect(prismaMock.projectParty.update.mock.calls[0]![0].data.archivedAt).toBeInstanceOf(Date);

    prismaMock.projectParty.update.mockClear();
    prismaMock.projectParty.findFirst.mockResolvedValue({ id: "pp1" });
    await updateProjectParty({
      organizationId: "org-1",
      actorUserId: "u1",
      partyId: "pp1",
      patch: { archived: false },
    });
    expect(prismaMock.projectParty.update.mock.calls[0]![0].data.archivedAt).toBeNull();
  });
});

describe("deleteProjectParty", () => {
  it("refuses to delete a party with attached expenses", async () => {
    prismaMock.projectParty.findFirst.mockResolvedValue({
      id: "pp1",
      name: "Acme",
      _count: { expenses: 3 },
    });
    await expect(
      deleteProjectParty({
        organizationId: "org-1",
        actorUserId: "u1",
        partyId: "pp1",
      }),
    ).rejects.toThrow(/Arhivirajte/);
    expect(prismaMock.projectParty.delete).not.toHaveBeenCalled();
  });

  it("deletes a party that has no expenses", async () => {
    prismaMock.projectParty.findFirst.mockResolvedValue({
      id: "pp1",
      name: "Acme",
      _count: { expenses: 0 },
    });
    prismaMock.projectParty.delete.mockResolvedValue({ id: "pp1" });
    await deleteProjectParty({
      organizationId: "org-1",
      actorUserId: "u1",
      partyId: "pp1",
    });
    expect(prismaMock.projectParty.delete).toHaveBeenCalledWith({ where: { id: "pp1" } });
  });
});
