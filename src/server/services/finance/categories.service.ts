import "server-only";

import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";

/**
 * Default-i seed-a koji preslikavaju postojeći `ProjectExpenseCategory`
 * enum. Isti `legacyEnum` povlači postojeće redove iz
 * `project_expense`-a u izveštaje po kategorijama.
 */
export const DEFAULT_EXPENSE_CATEGORIES: Array<{
  key: string;
  label: string;
  legacyEnum: string;
  sortOrder: number;
}> = [
  { key: "land", label: "Zemljište", legacyEnum: "LAND", sortOrder: 10 },
  { key: "construction", label: "Građevinski radovi", legacyEnum: "CONSTRUCTION", sortOrder: 20 },
  { key: "permit", label: "Dozvole i takse", legacyEnum: "PERMIT", sortOrder: 30 },
  { key: "utility", label: "Komunalije i priključci", legacyEnum: "UTILITY", sortOrder: 40 },
  { key: "marketing", label: "Marketing i prodaja", legacyEnum: "MARKETING", sortOrder: 50 },
  { key: "professional", label: "Profesionalne usluge", legacyEnum: "PROFESSIONAL", sortOrder: 60 },
  { key: "tax", label: "Porezi", legacyEnum: "TAX", sortOrder: 70 },
  { key: "other", label: "Ostalo", legacyEnum: "OTHER", sortOrder: 80 },
];

export const DEFAULT_REVENUE_CATEGORIES: Array<{
  key: string;
  label: string;
  sortOrder: number;
}> = [
  { key: "sale", label: "Prodaja jedinica", sortOrder: 10 },
  { key: "subsidy", label: "Subvencije", sortOrder: 20 },
  { key: "misc", label: "Ostali prihodi", sortOrder: 30 },
];

/**
 * Seed-uje default-ne kategorije za jednu organizaciju ako ih nema.
 * Idempotentno — ne prepisuje postojeće (upsert ignore na `sortOrder`
 * je OK; ako operator već promenio label, čuva njegov izbor).
 */
export async function seedDefaultCategories(organizationId: string): Promise<{
  expense: number;
  revenue: number;
}> {
  let expenseCount = 0;
  for (const cat of DEFAULT_EXPENSE_CATEGORIES) {
    await prisma.financeCategory.upsert({
      where: {
        organizationId_kind_key: {
          organizationId,
          kind: "EXPENSE",
          key: cat.key,
        },
      },
      update: {},
      create: {
        organizationId,
        kind: "EXPENSE",
        key: cat.key,
        label: cat.label,
        legacyEnum: cat.legacyEnum,
        sortOrder: cat.sortOrder,
      },
    });
    expenseCount += 1;
  }

  let revenueCount = 0;
  for (const cat of DEFAULT_REVENUE_CATEGORIES) {
    await prisma.financeCategory.upsert({
      where: {
        organizationId_kind_key: {
          organizationId,
          kind: "REVENUE",
          key: cat.key,
        },
      },
      update: {},
      create: {
        organizationId,
        kind: "REVENUE",
        key: cat.key,
        label: cat.label,
        sortOrder: cat.sortOrder,
      },
    });
    revenueCount += 1;
  }

  return { expense: expenseCount, revenue: revenueCount };
}

export async function listCategories(args: {
  organizationId: string;
  kind?: "EXPENSE" | "REVENUE" | "TRANSFER";
}) {
  return prisma.financeCategory.findMany({
    where: {
      organizationId: args.organizationId,
      archivedAt: null,
      ...(args.kind ? { kind: args.kind } : {}),
    },
    orderBy: [{ kind: "asc" }, { sortOrder: "asc" }, { label: "asc" }],
  });
}

export async function archiveCategory(args: {
  organizationId: string;
  categoryId: string;
}) {
  const row = await prisma.financeCategory.findUnique({
    where: { id: args.categoryId },
    select: { organizationId: true },
  });
  if (!row) return;
  if (row.organizationId !== args.organizationId) {
    throw DomainErrors.forbidden("Kategorija ne pripada ovoj organizaciji.");
  }
  await prisma.financeCategory.update({
    where: { id: args.categoryId },
    data: { archivedAt: new Date() },
  });
}
