import "server-only";
import { Prisma } from "@prisma/client";

import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";
import { toDecimal } from "@/lib/formatters/money";

/**
 * Project P&L service - Faza 8.1 (A5).
 *
 * Prihod = SUM(sale.finalPrice) filtered
 *   `status IN CONTRACTED, PAYMENT_IN_PROGRESS, PAID, HANDED_OVER`.
 * Trošak = SUM po kategoriji iz knjige troškova (`ProjectExpense`) kada
 *   postoje stavke u toj kategoriji; za kategorije bez stavki koristi
 *   se stari skalar na `Project` (landCost, constructionCost,
 *   marketingCost, otherCost) kao fallback.
 *   + SUM(commission.adjustedAmount ?? calculatedAmount)
 * Commission has no `paidAmount` column - paid is `status = PAID` /
 * `paidAt`. P&L uses the recognized amount, not a fictional field.
 * Neto  = Prihod − Trošak.
 *
 * Sve troškovne stavke su opcione - ako investitor još nije uneo
 * pare, panel prikazuje "još nema unetih troškova" umesto haosa.
 */

const ACCOUNTABLE_SALE_STATUSES: Prisma.SaleWhereInput["status"] = {
  in: ["CONTRACTED", "PAYMENT_IN_PROGRESS", "PAID", "HANDED_OVER"],
};

export interface ProjectPnlRow {
  projectId: string;
  projectName: string;
  currency: string;
  landCost: string;
  constructionCost: string;
  marketingCost: string;
  otherCost: string;
  commissionCost: string;
  totalCost: string;
  revenue: string;
  netMargin: string;
  hasCosts: boolean;
  salesCount: number;
}

export interface ProjectPnlSummary {
  currency: string;
  revenueTotal: string;
  costTotal: string;
  netMargin: string;
}

export interface ProjectPnlReport {
  rows: ProjectPnlRow[];
  summaries: ProjectPnlSummary[];
}

export async function computeProjectPnl(input: {
  organizationId: string;
  projectId?: string;
}): Promise<ProjectPnlReport> {
  const projects = await prisma.project.findMany({
    where: {
      organizationId: input.organizationId,
      archivedAt: null,
      ...(input.projectId ? { id: input.projectId } : {}),
    },
    select: {
      id: true,
      name: true,
      defaultCurrency: true,
      landCost: true,
      constructionCost: true,
      marketingCost: true,
      otherCost: true,
    },
    orderBy: { name: "asc" },
  });

  if (projects.length === 0) {
    return { rows: [], summaries: [] };
  }

  const ids = projects.map((p) => p.id);

  const [salesAgg, perProjectCommissions, expenseRows] = await Promise.all([
    prisma.sale.groupBy({
      by: ["projectId", "currency"],
      where: {
        organizationId: input.organizationId,
        projectId: { in: ids },
        status: ACCOUNTABLE_SALE_STATUSES,
      },
      _sum: { finalPrice: true },
      _count: { _all: true },
    }),
    // One Commission row per sale (`saleId` is unique). Sum only real
    // Decimal columns - there is no `paidAmount` on this model.
    prisma.commission.groupBy({
      by: ["saleId"],
      where: {
        investorOrganizationId: input.organizationId,
        sale: {
          projectId: { in: ids },
          status: ACCOUNTABLE_SALE_STATUSES,
        },
      },
      _sum: { calculatedAmount: true, adjustedAmount: true },
    }),
    // Zbirno po (projectId, category) iz knjige troškova. Stavke su
    // u tri-pet valuta u ekstremnim slučajevima; zasada sabiramo bez
    // konverzije, a prikazujemo u `defaultCurrency` projekta. Ako se
    // pojavi više valuta, bruto suma je indikativna i poziva korisnika
    // da pogleda tabelu po valutama na ekranu Troškovi.
    prisma.projectExpense.groupBy({
      by: ["projectId", "category"],
      where: {
        organizationId: input.organizationId,
        projectId: { in: ids },
        archivedAt: null,
      },
      _sum: { grossAmount: true },
      _count: { _all: true },
    }),
  ]);
  const commissionSalesRel = perProjectCommissions.length
    ? await prisma.sale.findMany({
        where: {
          organizationId: input.organizationId,
          id: { in: perProjectCommissions.map((r) => r.saleId) },
        },
        select: { id: true, projectId: true },
      })
    : [];
  const saleToProject = new Map(commissionSalesRel.map((s) => [s.id, s.projectId]));
  const commissionByProject = new Map<string, { amount: import("decimal.js").default }>();
  for (const row of perProjectCommissions) {
    const projectId = saleToProject.get(row.saleId);
    if (!projectId) continue;
    const calculated = row._sum.calculatedAmount
      ? toDecimal(row._sum.calculatedAmount)
      : toDecimal(0);
    const value = row._sum.adjustedAmount ? toDecimal(row._sum.adjustedAmount) : calculated;
    const existing = commissionByProject.get(projectId);
    commissionByProject.set(
      projectId,
      existing ? { amount: existing.amount.add(value) } : { amount: value },
    );
  }

  // Grupiši stavke knjige troškova po projektu i kategoriji. Mapiranje
  // kategorija iz knjige na stare 4 "basket" vrednosti u PnL tabeli:
  //   LAND          → landCost
  //   CONSTRUCTION  → constructionCost
  //   MARKETING     → marketingCost
  //   PERMIT / UTILITY / PROFESSIONAL / TAX / OTHER → otherCost
  // Zbirno polje projekta (npr. landCost) se koristi samo ako za tu
  // kategoriju nema nijedne stavke — tako korisnik može postepeno da
  // prelazi sa "jedan broj u polju" na detaljan spisak.
  type BasketKey = "land" | "construction" | "marketing" | "other";
  const expensesByProjectBasket = new Map<string, Map<BasketKey, import("decimal.js").default>>();
  const bucketSeenCategories = new Map<string, Set<string>>();
  function basketForCategory(category: string): BasketKey {
    switch (category) {
      case "LAND":
        return "land";
      case "CONSTRUCTION":
        return "construction";
      case "MARKETING":
        return "marketing";
      default:
        return "other";
    }
  }
  for (const row of expenseRows) {
    const projectId = row.projectId;
    const basket = basketForCategory(row.category);
    const amount = row._sum.grossAmount ? toDecimal(row._sum.grossAmount) : toDecimal(0);
    const buckets =
      expensesByProjectBasket.get(projectId) ?? new Map<BasketKey, import("decimal.js").default>();
    buckets.set(basket, (buckets.get(basket) ?? toDecimal(0)).add(amount));
    expensesByProjectBasket.set(projectId, buckets);
    const seen = bucketSeenCategories.get(projectId) ?? new Set<string>();
    seen.add(row.category);
    bucketSeenCategories.set(projectId, seen);
  }

  const rows: ProjectPnlRow[] = projects.map((p) => {
    const projectSales = salesAgg.filter((s) => s.projectId === p.id);
    // Pick the "dominant" currency for the project - most projects
    // sell in a single currency; pick the project's default when the
    // sales list is empty.
    const dominantCurrency =
      projectSales.length > 0
        ? projectSales
            .slice()
            .sort((a, b) => (b._count._all as number) - (a._count._all as number))[0]!.currency
        : p.defaultCurrency;

    const revenue = projectSales
      .filter((s) => s.currency === dominantCurrency)
      .reduce(
        (acc, s) => acc.add(s._sum.finalPrice ? toDecimal(s._sum.finalPrice) : toDecimal(0)),
        toDecimal(0),
      );
    const salesCount = projectSales.reduce((acc, s) => acc + Number(s._count._all), 0);

    const buckets = expensesByProjectBasket.get(p.id);
    const seenCategories = bucketSeenCategories.get(p.id) ?? new Set<string>();
    const hasBucket = (basket: BasketKey): boolean => {
      if (!buckets) return false;
      return buckets.has(basket);
    };
    const land = hasBucket("land")
      ? buckets!.get("land")!
      : p.landCost
        ? toDecimal(p.landCost)
        : toDecimal(0);
    const construction = hasBucket("construction")
      ? buckets!.get("construction")!
      : p.constructionCost
        ? toDecimal(p.constructionCost)
        : toDecimal(0);
    const marketing = hasBucket("marketing")
      ? buckets!.get("marketing")!
      : p.marketingCost
        ? toDecimal(p.marketingCost)
        : toDecimal(0);
    const other = hasBucket("other")
      ? buckets!.get("other")!
      : p.otherCost
        ? toDecimal(p.otherCost)
        : toDecimal(0);
    const commission = commissionByProject.get(p.id)?.amount ?? toDecimal(0);

    const totalCost = land.add(construction).add(marketing).add(other).add(commission);
    const netMargin = revenue.sub(totalCost);
    const hasCosts =
      seenCategories.size > 0 ||
      p.landCost != null ||
      p.constructionCost != null ||
      p.marketingCost != null ||
      p.otherCost != null;

    return {
      projectId: p.id,
      projectName: p.name,
      currency: dominantCurrency,
      landCost: land.toString(),
      constructionCost: construction.toString(),
      marketingCost: marketing.toString(),
      otherCost: other.toString(),
      commissionCost: commission.toString(),
      totalCost: totalCost.toString(),
      revenue: revenue.toString(),
      netMargin: netMargin.toString(),
      hasCosts,
      salesCount,
    };
  });

  // Roll up per currency for the overall summary strip.
  const summaryMap = new Map<
    string,
    { revenue: import("decimal.js").default; cost: import("decimal.js").default }
  >();
  for (const r of rows) {
    const cur = r.currency;
    const existing = summaryMap.get(cur) ?? {
      revenue: toDecimal(0),
      cost: toDecimal(0),
    };
    summaryMap.set(cur, {
      revenue: existing.revenue.add(toDecimal(r.revenue)),
      cost: existing.cost.add(toDecimal(r.totalCost)),
    });
  }
  const summaries: ProjectPnlSummary[] = Array.from(summaryMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, agg]) => ({
      currency,
      revenueTotal: agg.revenue.toString(),
      costTotal: agg.cost.toString(),
      netMargin: agg.revenue.sub(agg.cost).toString(),
    }));

  return { rows, summaries };
}

export async function getProjectCostFields(input: { organizationId: string; projectId: string }) {
  const p = await prisma.project.findFirst({
    where: { id: input.projectId, organizationId: input.organizationId },
    select: {
      id: true,
      name: true,
      defaultCurrency: true,
      landCost: true,
      constructionCost: true,
      marketingCost: true,
      otherCost: true,
      budgetNote: true,
    },
  });
  if (!p) throw DomainErrors.notFound("Projekat");
  return p;
}
