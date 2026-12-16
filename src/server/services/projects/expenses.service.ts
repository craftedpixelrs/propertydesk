import "server-only";

import type { Prisma, ProjectExpenseCategory } from "@prisma/client";

import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";
import { recordAudit } from "@/server/audit/audit";
import { toDecimal } from "@/lib/formatters/money";

/**
 * Knjiga troškova projekta. Jedna stavka = jedna faktura ili jedan
 * ugovoreni iznos; plaćanja ne moraju da pokriju ceo iznos stavke
 * (delimične uplate, avansi, rate). Marža i dalje može da se
 * prikazuje iz starih skalarnih polja na `project` dok se ne unesu
 * stavke po kategoriji (vidi `pnl.service.ts`).
 */

export const PROJECT_EXPENSE_CATEGORIES: ProjectExpenseCategory[] = [
  "LAND",
  "CONSTRUCTION",
  "PERMIT",
  "UTILITY",
  "MARKETING",
  "PROFESSIONAL",
  "TAX",
  "OTHER",
];

function parseCategory(value: string | null | undefined): ProjectExpenseCategory {
  if (!value) return "OTHER";
  if ((PROJECT_EXPENSE_CATEGORIES as string[]).includes(value)) {
    return value as ProjectExpenseCategory;
  }
  throw DomainErrors.badRequest(`Nepoznata kategorija troška: ${value}`);
}

function normalizeCurrency(value: string | null | undefined, fallback = "EUR"): string {
  const trimmed = (value ?? "").trim().toUpperCase();
  if (!trimmed) return fallback;
  if (!/^[A-Z]{3}$/.test(trimmed)) {
    throw DomainErrors.validation(`Neispravna valuta: ${value ?? ""}`);
  }
  return trimmed;
}

function parseAmount(value: number | string, field = "iznos"): string {
  const decimal = toDecimal(value);
  if (decimal.isNaN()) {
    throw DomainErrors.validation(`Neispravan ${field}.`);
  }
  if (decimal.lessThan(0)) {
    throw DomainErrors.validation(`${field} mora biti ≥ 0.`);
  }
  return decimal.toFixed(2);
}

function parseDate(value: string | null | undefined, field: string): Date | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw DomainErrors.validation(`Neispravan ${field}.`);
  }
  return date;
}

function trimOrNull(value: string | null | undefined, max: number): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

export interface ExpensePaymentDto {
  id: string;
  paidAt: string; // ISO date (YYYY-MM-DD)
  amount: string;
  currency: string;
  method: string | null;
  reference: string | null;
  notes: string | null;
  createdByUserId: string | null;
  createdAt: Date;
}

export interface ExpenseDto {
  id: string;
  projectId: string;
  stepId: string | null;
  partyId: string | null;
  partyName: string | null;
  category: ProjectExpenseCategory;
  description: string;
  invoiceNumber: string | null;
  invoiceDate: string | null; // YYYY-MM-DD
  dueDate: string | null; // YYYY-MM-DD
  grossAmount: string;
  currency: string;
  paidAmount: string;
  remaining: string;
  isFullyPaid: boolean;
  isOverdue: boolean;
  notes: string | null;
  payments: ExpensePaymentDto[];
  createdAt: Date;
}

function toIsoDate(value: Date | null): string | null {
  if (!value) return null;
  return value.toISOString().slice(0, 10);
}

function toExpenseDto(row: {
  id: string;
  projectId: string;
  stepId: string | null;
  partyId: string | null;
  category: ProjectExpenseCategory;
  description: string;
  invoiceNumber: string | null;
  invoiceDate: Date | null;
  dueDate: Date | null;
  grossAmount: Prisma.Decimal;
  currency: string;
  notes: string | null;
  createdAt: Date;
  party: { name: string } | null;
  payments: Array<{
    id: string;
    paidAt: Date;
    amount: Prisma.Decimal;
    currency: string;
    method: string | null;
    reference: string | null;
    notes: string | null;
    createdByUserId: string | null;
    createdAt: Date;
  }>;
}): ExpenseDto {
  const gross = toDecimal(row.grossAmount);
  const paid = row.payments.reduce((acc, p) => acc.add(toDecimal(p.amount)), toDecimal(0));
  const remaining = gross.sub(paid);
  const isFullyPaid = remaining.lessThanOrEqualTo(0);
  const isOverdue = !isFullyPaid && row.dueDate ? row.dueDate.getTime() < Date.now() : false;
  return {
    id: row.id,
    projectId: row.projectId,
    stepId: row.stepId,
    partyId: row.partyId,
    partyName: row.party?.name ?? null,
    category: row.category,
    description: row.description,
    invoiceNumber: row.invoiceNumber,
    invoiceDate: toIsoDate(row.invoiceDate),
    dueDate: toIsoDate(row.dueDate),
    grossAmount: gross.toFixed(2),
    currency: row.currency,
    paidAmount: paid.toFixed(2),
    remaining: remaining.toFixed(2),
    isFullyPaid,
    isOverdue,
    notes: row.notes,
    payments: row.payments.map((p) => ({
      id: p.id,
      paidAt: toIsoDate(p.paidAt)!,
      amount: toDecimal(p.amount).toFixed(2),
      currency: p.currency,
      method: p.method,
      reference: p.reference,
      notes: p.notes,
      createdByUserId: p.createdByUserId,
      createdAt: p.createdAt,
    })),
    createdAt: row.createdAt,
  };
}

const expenseInclude = {
  party: { select: { name: true } },
  payments: { orderBy: { paidAt: "asc" } },
} satisfies Prisma.ProjectExpenseInclude;

async function assertProjectOwned(organizationId: string, projectId: string): Promise<void> {
  const project = await prisma.project.findFirst({
    where: { id: projectId, organizationId },
    select: { id: true },
  });
  if (!project) throw DomainErrors.notFound("Projekat");
}

async function assertStepBelongsToProject(
  organizationId: string,
  projectId: string,
  stepId: string,
): Promise<void> {
  const step = await prisma.projectStep.findFirst({
    where: { id: stepId, organizationId, projectId },
    select: { id: true },
  });
  if (!step) {
    throw DomainErrors.badRequest("Korak ne pripada ovom projektu.");
  }
}

async function assertPartyExists(organizationId: string, partyId: string): Promise<void> {
  const party = await prisma.projectParty.findFirst({
    where: { id: partyId, organizationId },
    select: { id: true },
  });
  if (!party) throw DomainErrors.notFound("Druga strana");
}

async function loadExpenseOrThrow(organizationId: string, expenseId: string) {
  const expense = await prisma.projectExpense.findFirst({
    where: { id: expenseId, organizationId },
    include: expenseInclude,
  });
  if (!expense) throw DomainErrors.notFound("Stavka troška");
  return expense;
}

export async function listProjectExpenses(input: {
  organizationId: string;
  projectId: string;
  category?: ProjectExpenseCategory | null;
  partyId?: string | null;
  stepId?: string | null;
}): Promise<ExpenseDto[]> {
  await assertProjectOwned(input.organizationId, input.projectId);
  const where: Prisma.ProjectExpenseWhereInput = {
    organizationId: input.organizationId,
    projectId: input.projectId,
    archivedAt: null,
    ...(input.category ? { category: input.category } : {}),
    ...(input.partyId ? { partyId: input.partyId } : {}),
    ...(input.stepId ? { stepId: input.stepId } : {}),
  };
  const rows = await prisma.projectExpense.findMany({
    where,
    include: expenseInclude,
    orderBy: [{ invoiceDate: "desc" }, { createdAt: "desc" }],
  });
  return rows.map(toExpenseDto);
}

export interface ExpenseCategorySummary {
  category: ProjectExpenseCategory;
  currency: string;
  grossTotal: string;
  paidTotal: string;
  remainingTotal: string;
  count: number;
}

export interface ProjectExpensesSummary {
  byCategory: ExpenseCategorySummary[];
  grandTotals: Array<{
    currency: string;
    grossTotal: string;
    paidTotal: string;
    remainingTotal: string;
  }>;
}

/**
 * Agregat po kategoriji i valuti za prikaz na vrhu ekrana Troškovi.
 */
export async function summarizeProjectExpenses(input: {
  organizationId: string;
  projectId: string;
}): Promise<ProjectExpensesSummary> {
  await assertProjectOwned(input.organizationId, input.projectId);
  const items = await listProjectExpenses(input);
  const byKey = new Map<string, ExpenseCategorySummary>();
  for (const expense of items) {
    const key = `${expense.category}|${expense.currency}`;
    const existing = byKey.get(key) ?? {
      category: expense.category,
      currency: expense.currency,
      grossTotal: "0",
      paidTotal: "0",
      remainingTotal: "0",
      count: 0,
    };
    existing.grossTotal = toDecimal(existing.grossTotal)
      .add(toDecimal(expense.grossAmount))
      .toFixed(2);
    existing.paidTotal = toDecimal(existing.paidTotal)
      .add(toDecimal(expense.paidAmount))
      .toFixed(2);
    existing.remainingTotal = toDecimal(existing.remainingTotal)
      .add(toDecimal(expense.remaining))
      .toFixed(2);
    existing.count += 1;
    byKey.set(key, existing);
  }
  const byCategory = Array.from(byKey.values()).sort((a, b) => {
    if (a.category !== b.category) return a.category.localeCompare(b.category);
    return a.currency.localeCompare(b.currency);
  });
  const grandMap = new Map<string, { gross: string; paid: string; remaining: string }>();
  for (const row of byCategory) {
    const existing = grandMap.get(row.currency) ?? {
      gross: "0",
      paid: "0",
      remaining: "0",
    };
    grandMap.set(row.currency, {
      gross: toDecimal(existing.gross).add(toDecimal(row.grossTotal)).toFixed(2),
      paid: toDecimal(existing.paid).add(toDecimal(row.paidTotal)).toFixed(2),
      remaining: toDecimal(existing.remaining).add(toDecimal(row.remainingTotal)).toFixed(2),
    });
  }
  const grandTotals = Array.from(grandMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, agg]) => ({
      currency,
      grossTotal: agg.gross,
      paidTotal: agg.paid,
      remainingTotal: agg.remaining,
    }));
  return { byCategory, grandTotals };
}

export async function createProjectExpense(input: {
  organizationId: string;
  actorUserId: string;
  projectId: string;
  category?: string | null;
  description: string;
  stepId?: string | null;
  partyId?: string | null;
  invoiceNumber?: string | null;
  invoiceDate?: string | null;
  dueDate?: string | null;
  grossAmount: number | string;
  currency?: string | null;
  notes?: string | null;
}): Promise<ExpenseDto> {
  await assertProjectOwned(input.organizationId, input.projectId);
  const description = (input.description ?? "").trim();
  if (!description) throw DomainErrors.validation("Opis troška je obavezan.");
  if (description.length > 500) {
    throw DomainErrors.validation("Opis troška je predugačak (max 500 znakova).");
  }
  if (input.stepId) {
    await assertStepBelongsToProject(input.organizationId, input.projectId, input.stepId);
  }
  if (input.partyId) {
    await assertPartyExists(input.organizationId, input.partyId);
  }
  const created = await prisma.projectExpense.create({
    data: {
      organizationId: input.organizationId,
      projectId: input.projectId,
      stepId: input.stepId ?? null,
      partyId: input.partyId ?? null,
      category: parseCategory(input.category),
      description,
      invoiceNumber: trimOrNull(input.invoiceNumber, 120),
      invoiceDate: parseDate(input.invoiceDate, "datum fakture"),
      dueDate: parseDate(input.dueDate, "rok plaćanja"),
      grossAmount: parseAmount(input.grossAmount, "bruto iznos"),
      currency: normalizeCurrency(input.currency),
      notes: trimOrNull(input.notes, 2000),
      createdByUserId: input.actorUserId,
    } satisfies Prisma.ProjectExpenseUncheckedCreateInput,
    include: expenseInclude,
  });
  await recordAudit({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    entityType: "ProjectExpense",
    entityId: created.id,
    action: "project.expense_created",
    metadata: {
      projectId: created.projectId,
      category: created.category,
      grossAmount: toDecimal(created.grossAmount).toFixed(2),
      currency: created.currency,
    },
  });
  return toExpenseDto(created);
}

export async function updateProjectExpense(input: {
  organizationId: string;
  actorUserId: string;
  expenseId: string;
  patch: {
    category?: string | null;
    description?: string;
    stepId?: string | null;
    partyId?: string | null;
    invoiceNumber?: string | null;
    invoiceDate?: string | null;
    dueDate?: string | null;
    grossAmount?: number | string;
    currency?: string | null;
    notes?: string | null;
  };
}): Promise<ExpenseDto> {
  const existing = await loadExpenseOrThrow(input.organizationId, input.expenseId);
  const data: Prisma.ProjectExpenseUpdateInput = {};
  if (input.patch.category !== undefined) {
    data.category = parseCategory(input.patch.category);
  }
  if (input.patch.description !== undefined) {
    const next = input.patch.description.trim();
    if (!next) throw DomainErrors.validation("Opis troška je obavezan.");
    if (next.length > 500) {
      throw DomainErrors.validation("Opis troška je predugačak (max 500 znakova).");
    }
    data.description = next;
  }
  if (input.patch.stepId !== undefined) {
    if (input.patch.stepId) {
      await assertStepBelongsToProject(
        input.organizationId,
        existing.projectId,
        input.patch.stepId,
      );
      data.step = { connect: { id: input.patch.stepId } };
    } else {
      data.step = { disconnect: true };
    }
  }
  if (input.patch.partyId !== undefined) {
    if (input.patch.partyId) {
      await assertPartyExists(input.organizationId, input.patch.partyId);
      data.party = { connect: { id: input.patch.partyId } };
    } else {
      data.party = { disconnect: true };
    }
  }
  if (input.patch.invoiceNumber !== undefined) {
    data.invoiceNumber = trimOrNull(input.patch.invoiceNumber, 120);
  }
  if (input.patch.invoiceDate !== undefined) {
    data.invoiceDate = parseDate(input.patch.invoiceDate, "datum fakture");
  }
  if (input.patch.dueDate !== undefined) {
    data.dueDate = parseDate(input.patch.dueDate, "rok plaćanja");
  }
  if (input.patch.grossAmount !== undefined) {
    data.grossAmount = parseAmount(input.patch.grossAmount, "bruto iznos");
  }
  if (input.patch.currency !== undefined) {
    data.currency = normalizeCurrency(input.patch.currency, existing.currency);
  }
  if (input.patch.notes !== undefined) {
    data.notes = trimOrNull(input.patch.notes, 2000);
  }
  const updated = await prisma.projectExpense.update({
    where: { id: existing.id },
    data,
    include: expenseInclude,
  });
  await recordAudit({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    entityType: "ProjectExpense",
    entityId: updated.id,
    action: "project.expense_updated",
    metadata: { changedKeys: Object.keys(input.patch) },
  });
  return toExpenseDto(updated);
}

export async function deleteProjectExpense(input: {
  organizationId: string;
  actorUserId: string;
  expenseId: string;
}): Promise<void> {
  const existing = await loadExpenseOrThrow(input.organizationId, input.expenseId);
  await prisma.projectExpense.delete({ where: { id: existing.id } });
  await recordAudit({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    entityType: "ProjectExpense",
    entityId: existing.id,
    action: "project.expense_deleted",
    metadata: { projectId: existing.projectId },
  });
}

export async function addExpensePayment(input: {
  organizationId: string;
  actorUserId: string;
  expenseId: string;
  paidAt: string;
  amount: number | string;
  currency?: string | null;
  method?: string | null;
  reference?: string | null;
  notes?: string | null;
}): Promise<ExpenseDto> {
  const expense = await loadExpenseOrThrow(input.organizationId, input.expenseId);
  const paidAt = parseDate(input.paidAt, "datum uplate");
  if (!paidAt) throw DomainErrors.validation("Datum uplate je obavezan.");
  const amount = parseAmount(input.amount, "iznos uplate");
  if (toDecimal(amount).lessThanOrEqualTo(0)) {
    throw DomainErrors.validation("Iznos uplate mora biti veći od 0.");
  }
  await prisma.projectExpensePayment.create({
    data: {
      organizationId: input.organizationId,
      expenseId: expense.id,
      paidAt,
      amount,
      currency: normalizeCurrency(input.currency, expense.currency),
      method: trimOrNull(input.method, 60),
      reference: trimOrNull(input.reference, 120),
      notes: trimOrNull(input.notes, 2000),
      createdByUserId: input.actorUserId,
    } satisfies Prisma.ProjectExpensePaymentUncheckedCreateInput,
  });
  await recordAudit({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    entityType: "ProjectExpense",
    entityId: expense.id,
    action: "project.expense_payment_created",
    metadata: { amount, paidAt: paidAt.toISOString().slice(0, 10) },
  });
  const reloaded = await loadExpenseOrThrow(input.organizationId, expense.id);
  return toExpenseDto(reloaded);
}

export async function deleteExpensePayment(input: {
  organizationId: string;
  actorUserId: string;
  paymentId: string;
}): Promise<void> {
  const payment = await prisma.projectExpensePayment.findFirst({
    where: { id: input.paymentId, organizationId: input.organizationId },
    select: { id: true, expenseId: true },
  });
  if (!payment) throw DomainErrors.notFound("Uplata");
  await prisma.projectExpensePayment.delete({ where: { id: payment.id } });
  await recordAudit({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    entityType: "ProjectExpense",
    entityId: payment.expenseId,
    action: "project.expense_payment_deleted",
    metadata: { paymentId: payment.id },
  });
}
