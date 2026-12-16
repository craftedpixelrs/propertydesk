import { beforeEach, describe, expect, it, vi } from "vitest";
import Decimal from "decimal.js";

const prismaMock = vi.hoisted(() => ({
  project: { findMany: vi.fn() },
  sale: { groupBy: vi.fn(), findMany: vi.fn() },
  commission: { groupBy: vi.fn() },
  projectExpense: { groupBy: vi.fn() },
}));

vi.mock("@/server/db/prisma", () => ({ prisma: prismaMock }));

import { computeProjectPnl } from "./pnl.service";

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.projectExpense.groupBy.mockResolvedValue([]);
});

describe("computeProjectPnl", () => {
  it("scopes commissions by investorOrganizationId, not organizationId", async () => {
    prismaMock.project.findMany.mockResolvedValue([
      {
        id: "p1",
        name: "Park",
        defaultCurrency: "EUR",
        landCost: null,
        constructionCost: null,
        marketingCost: null,
        otherCost: null,
      },
    ]);
    prismaMock.sale.groupBy.mockResolvedValue([]);
    prismaMock.sale.findMany.mockResolvedValue([]);
    prismaMock.commission.groupBy.mockResolvedValue([]);

    await computeProjectPnl({ organizationId: "org-1" });

    expect(prismaMock.commission.groupBy).toHaveBeenCalled();
    for (const call of prismaMock.commission.groupBy.mock.calls) {
      const arg = call[0] as {
        where: Record<string, unknown>;
        _sum: Record<string, unknown>;
      };
      expect(arg.where.organizationId).toBeUndefined();
      expect(arg.where.investorOrganizationId).toBe("org-1");
      expect(arg._sum.paidAmount).toBeUndefined();
      expect(arg._sum.calculatedAmount).toBe(true);
    }
  });

  it("falls back to scalar project cost when a category has no expense items", async () => {
    prismaMock.project.findMany.mockResolvedValue([
      {
        id: "p1",
        name: "Park",
        defaultCurrency: "EUR",
        landCost: new Decimal("10000"),
        constructionCost: new Decimal("20000"),
        marketingCost: null,
        otherCost: null,
      },
    ]);
    prismaMock.sale.groupBy.mockResolvedValue([]);
    prismaMock.sale.findMany.mockResolvedValue([]);
    prismaMock.commission.groupBy.mockResolvedValue([]);
    prismaMock.projectExpense.groupBy.mockResolvedValue([]);

    const out = await computeProjectPnl({ organizationId: "org-1" });
    expect(out.rows[0]!.landCost).toBe("10000");
    expect(out.rows[0]!.constructionCost).toBe("20000");
    expect(out.rows[0]!.marketingCost).toBe("0");
    expect(out.rows[0]!.otherCost).toBe("0");
    expect(out.rows[0]!.hasCosts).toBe(true);
  });

  it("prefers category totals from the expense book over scalar fields", async () => {
    prismaMock.project.findMany.mockResolvedValue([
      {
        id: "p1",
        name: "Park",
        defaultCurrency: "EUR",
        landCost: new Decimal("999999"),
        constructionCost: null,
        marketingCost: null,
        otherCost: null,
      },
    ]);
    prismaMock.sale.groupBy.mockResolvedValue([]);
    prismaMock.sale.findMany.mockResolvedValue([]);
    prismaMock.commission.groupBy.mockResolvedValue([]);
    prismaMock.projectExpense.groupBy.mockResolvedValue([
      {
        projectId: "p1",
        category: "LAND",
        _sum: { grossAmount: new Decimal("12345.67") },
        _count: { _all: 2 },
      },
      {
        projectId: "p1",
        category: "PERMIT",
        _sum: { grossAmount: new Decimal("500") },
        _count: { _all: 1 },
      },
      {
        projectId: "p1",
        category: "TAX",
        _sum: { grossAmount: new Decimal("250") },
        _count: { _all: 1 },
      },
    ]);

    const out = await computeProjectPnl({ organizationId: "org-1" });
    // LAND stavka pokriva kategoriju — skalarno polje (999999) se
    // ignoriše.
    expect(out.rows[0]!.landCost).toBe("12345.67");
    // PERMIT + TAX padaju u "other" korpu.
    expect(out.rows[0]!.otherCost).toBe("750");
    expect(out.rows[0]!.hasCosts).toBe(true);
  });

  it("hasCosts is true when a category item exists even without any scalar field", async () => {
    prismaMock.project.findMany.mockResolvedValue([
      {
        id: "p1",
        name: "Park",
        defaultCurrency: "EUR",
        landCost: null,
        constructionCost: null,
        marketingCost: null,
        otherCost: null,
      },
    ]);
    prismaMock.sale.groupBy.mockResolvedValue([]);
    prismaMock.sale.findMany.mockResolvedValue([]);
    prismaMock.commission.groupBy.mockResolvedValue([]);
    prismaMock.projectExpense.groupBy.mockResolvedValue([
      {
        projectId: "p1",
        category: "OTHER",
        _sum: { grossAmount: new Decimal("100") },
        _count: { _all: 1 },
      },
    ]);

    const out = await computeProjectPnl({ organizationId: "org-1" });
    expect(out.rows[0]!.hasCosts).toBe(true);
    expect(out.rows[0]!.otherCost).toBe("100");
  });
});
