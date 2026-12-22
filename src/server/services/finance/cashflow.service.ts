import "server-only";

import type { CashflowDirection, CashflowKind } from "@prisma/client";

import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";

export interface RecordCashflowArgs {
  organizationId: string;
  projectId?: string;
  kind?: CashflowKind;
  direction: CashflowDirection;
  categoryId?: string;
  costCenterId?: string;
  occurredAt: Date;
  amount: string;
  currency?: string;
  description?: string;
  sourceType?: string;
  sourceId?: string;
}

export async function recordCashflow(args: RecordCashflowArgs): Promise<string> {
  const row = await prisma.cashflowEntry.create({
    data: {
      organizationId: args.organizationId,
      projectId: args.projectId ?? null,
      kind: args.kind ?? "ACTUAL",
      direction: args.direction,
      categoryId: args.categoryId ?? null,
      costCenterId: args.costCenterId ?? null,
      occurredAt: args.occurredAt,
      amount: args.amount,
      currency: args.currency ?? "EUR",
      description: args.description ?? null,
      sourceType: args.sourceType ?? null,
      sourceId: args.sourceId ?? null,
    },
  });
  return row.id;
}

export interface CashflowSummary {
  currency: string;
  planInflow: string;
  planOutflow: string;
  actualInflow: string;
  actualOutflow: string;
  net: string;
}

/**
 * Agregira cash flow po VALUTI (nikad ne sabira različite valute — to je
 * eksplicitno zabranjeno u planu). Vraća po jedan sažetak po valuti.
 *
 * Napomena: ovo NIJE računovodstveni izveštaj. Za zakonski usklađene
 * izveštaje koristiti export u eksterni alat.
 */
export async function summarizeCashflow(args: {
  organizationId: string;
  projectId?: string;
  from?: Date;
  to?: Date;
}): Promise<CashflowSummary[]> {
  const where = {
    organizationId: args.organizationId,
    ...(args.projectId ? { projectId: args.projectId } : {}),
    ...(args.from || args.to
      ? {
          occurredAt: {
            ...(args.from ? { gte: args.from } : {}),
            ...(args.to ? { lte: args.to } : {}),
          },
        }
      : {}),
  };

  const grouped = await prisma.cashflowEntry.groupBy({
    by: ["currency", "kind", "direction"],
    where,
    _sum: { amount: true },
  });

  const map = new Map<string, CashflowSummary>();
  for (const row of grouped) {
    const summary = map.get(row.currency) ?? {
      currency: row.currency,
      planInflow: "0",
      planOutflow: "0",
      actualInflow: "0",
      actualOutflow: "0",
      net: "0",
    };
    const amount = row._sum.amount?.toString() ?? "0";
    if (row.kind === "PLAN" && row.direction === "INFLOW") summary.planInflow = amount;
    if (row.kind === "PLAN" && row.direction === "OUTFLOW") summary.planOutflow = amount;
    if (row.kind === "ACTUAL" && row.direction === "INFLOW") summary.actualInflow = amount;
    if (row.kind === "ACTUAL" && row.direction === "OUTFLOW") summary.actualOutflow = amount;
    map.set(row.currency, summary);
  }

  for (const summary of map.values()) {
    const inflow = Number(summary.actualInflow);
    const outflow = Number(summary.actualOutflow);
    summary.net = (inflow - outflow).toFixed(2);
  }
  return Array.from(map.values()).sort((a, b) => a.currency.localeCompare(b.currency));
}

/**
 * Plan vs realizacija za jedan projekat i period.
 */
export async function planVsActual(args: {
  organizationId: string;
  projectId: string;
  from?: Date;
  to?: Date;
}) {
  const summaries = await summarizeCashflow(args);
  if (summaries.length === 0) {
    throw DomainErrors.notFound("Nema cash-flow redova za zadati period.");
  }
  return summaries.map((s) => ({
    currency: s.currency,
    planInflow: s.planInflow,
    actualInflow: s.actualInflow,
    inflowVariance: (Number(s.actualInflow) - Number(s.planInflow)).toFixed(2),
    planOutflow: s.planOutflow,
    actualOutflow: s.actualOutflow,
    outflowVariance: (Number(s.actualOutflow) - Number(s.planOutflow)).toFixed(2),
    net: s.net,
  }));
}
