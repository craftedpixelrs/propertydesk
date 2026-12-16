import { beforeEach, describe, expect, it, vi } from "vitest";
import Decimal from "decimal.js";

const prismaMock = vi.hoisted(() => ({
  project: { findFirst: vi.fn() },
  projectParcel: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  projectParty: { findFirst: vi.fn() },
  projectExpense: { findMany: vi.fn() },
  landSellerDeal: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    findUniqueOrThrow: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  landDealUnitSwap: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  unit: { findFirst: vi.fn() },
}));

vi.mock("@/server/db/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/server/audit/audit", () => ({ recordAudit: vi.fn() }));

import {
  addLandDealSwap,
  createLandDeal,
  createProjectParcel,
  listLandDeals,
  loadUnitLandDealFlags,
} from "./land.service";

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.project.findFirst.mockResolvedValue({ id: "p1" });
});

describe("createProjectParcel", () => {
  it("rejects missing cadastre number", async () => {
    await expect(
      createProjectParcel({
        organizationId: "org-1",
        actorUserId: "u1",
        projectId: "p1",
        cadastreNumber: "   ",
      }),
    ).rejects.toThrow(/obavezan/);
  });

  it("defaults mortgage status to NONE and currency to EUR", async () => {
    prismaMock.projectParcel.create.mockResolvedValue({
      id: "pc1",
      cadastreNumber: "123/4",
      cadastralMunicipality: null,
      area: null,
      address: null,
      mortgageStatus: "NONE",
      mortgageHolder: null,
      mortgageAmount: null,
      mortgageCurrency: "EUR",
      notes: null,
      archivedAt: null,
      createdAt: new Date(),
    });
    const out = await createProjectParcel({
      organizationId: "org-1",
      actorUserId: "u1",
      projectId: "p1",
      cadastreNumber: "123/4",
    });
    expect(out.mortgageStatus).toBe("NONE");
    expect(out.mortgageCurrency).toBe("EUR");
  });
});

describe("createLandDeal", () => {
  it("forces cashAmount to null for SWAP-only deals", async () => {
    prismaMock.projectParty.findFirst.mockResolvedValue({ id: "pty1" });
    prismaMock.landSellerDeal.create.mockResolvedValue({
      id: "d1",
      projectId: "p1",
      parcelId: null,
      sellerPartyId: "pty1",
      organizationId: "org-1",
      dealType: "SWAP",
      cashAmount: null,
      cashCurrency: "EUR",
      signedAt: null,
      notes: null,
      parcel: null,
      sellerParty: { id: "pty1", name: "Petar P." },
      swaps: [],
    });
    prismaMock.projectExpense.findMany.mockResolvedValue([]);
    const out = await createLandDeal({
      organizationId: "org-1",
      actorUserId: "u1",
      projectId: "p1",
      sellerPartyId: "pty1",
      dealType: "SWAP",
      cashAmount: 9999, // caller provides it, but SWAP ignores it
    });
    expect(out.cashAmount).toBeNull();
    expect(prismaMock.landSellerDeal.create.mock.calls[0]![0].data.cashAmount).toBeNull();
  });
});

describe("listLandDeals", () => {
  it("sums cash paid from LAND expenses for the same seller and matches currency", async () => {
    prismaMock.landSellerDeal.findMany.mockResolvedValue([
      {
        id: "d1",
        organizationId: "org-1",
        projectId: "p1",
        parcelId: null,
        sellerPartyId: "pty1",
        dealType: "CASH",
        cashAmount: new Decimal("1000"),
        cashCurrency: "EUR",
        signedAt: null,
        notes: null,
        parcel: null,
        sellerParty: { id: "pty1", name: "Petar P." },
        swaps: [],
      },
    ]);
    prismaMock.projectExpense.findMany.mockResolvedValue([
      {
        id: "e1",
        currency: "EUR",
        payments: [
          { amount: new Decimal("400"), currency: "EUR" },
          { amount: new Decimal("200"), currency: "EUR" },
          { amount: new Decimal("999"), currency: "USD" },
        ],
      },
    ]);
    const out = await listLandDeals({ organizationId: "org-1", projectId: "p1" });
    expect(out[0]!.cashPaid).toBe("600.00");
    expect(out[0]!.cashRemaining).toBe("400.00");
    expect(out[0]!.fullyPaidCashPart).toBe(false);
  });

  it("marks SWAP deals as fully handed over only when every unit is handed over", async () => {
    prismaMock.landSellerDeal.findMany.mockResolvedValue([
      {
        id: "d1",
        organizationId: "org-1",
        projectId: "p1",
        parcelId: null,
        sellerPartyId: "pty1",
        dealType: "SWAP",
        cashAmount: null,
        cashCurrency: "EUR",
        signedAt: null,
        notes: null,
        parcel: null,
        sellerParty: { id: "pty1", name: "Petar P." },
        swaps: [
          {
            id: "sw1",
            unitId: "u1",
            agreedValue: new Decimal("50000"),
            currency: "EUR",
            handedOverAt: new Date(),
            notes: null,
            unit: { id: "u1", code: "A1" },
          },
          {
            id: "sw2",
            unitId: "u2",
            agreedValue: new Decimal("40000"),
            currency: "EUR",
            handedOverAt: null,
            notes: null,
            unit: { id: "u2", code: "A2" },
          },
        ],
      },
    ]);
    prismaMock.projectExpense.findMany.mockResolvedValue([]);
    const out = await listLandDeals({ organizationId: "org-1", projectId: "p1" });
    expect(out[0]!.fullyPaidCashPart).toBe(true); // SWAP deal has no cash part
    expect(out[0]!.handedOverCount).toBe(1);
    expect(out[0]!.fullyHandedOverSwapPart).toBe(false);
  });
});

describe("addLandDealSwap", () => {
  it("refuses to add the same unit twice to the same deal", async () => {
    prismaMock.landSellerDeal.findFirst.mockResolvedValue({
      id: "d1",
      projectId: "p1",
      cashCurrency: "EUR",
    });
    prismaMock.unit.findFirst.mockResolvedValue({ id: "u1" });
    prismaMock.landDealUnitSwap.findFirst.mockResolvedValue({ id: "existing" });
    await expect(
      addLandDealSwap({
        organizationId: "org-1",
        actorUserId: "u1",
        dealId: "d1",
        unitId: "u1",
        agreedValue: 50000,
      }),
    ).rejects.toThrow(/već u zameni/);
    expect(prismaMock.landDealUnitSwap.create).not.toHaveBeenCalled();
  });
});

describe("loadUnitLandDealFlags", () => {
  it("returns a per-unit flag with seller name and handover state", async () => {
    prismaMock.landDealUnitSwap.findMany.mockResolvedValue([
      {
        unitId: "u1",
        handedOverAt: new Date(),
        deal: { id: "d1", sellerParty: { name: "Petar P." } },
      },
      {
        unitId: "u2",
        handedOverAt: null,
        deal: { id: "d1", sellerParty: { name: "Petar P." } },
      },
    ]);
    const out = await loadUnitLandDealFlags({
      organizationId: "org-1",
      unitIds: ["u1", "u2", "u3"],
    });
    expect(out.get("u1")?.handedOver).toBe(true);
    expect(out.get("u2")?.handedOver).toBe(false);
    expect(out.get("u3")).toBeUndefined();
    expect(out.get("u1")?.sellerName).toBe("Petar P.");
  });

  it("returns an empty map when the input is empty (no query)", async () => {
    const out = await loadUnitLandDealFlags({
      organizationId: "org-1",
      unitIds: [],
    });
    expect(out.size).toBe(0);
    expect(prismaMock.landDealUnitSwap.findMany).not.toHaveBeenCalled();
  });
});
