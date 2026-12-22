import "server-only";

import type { BudgetScope } from "@prisma/client";

import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";

export interface CreateBudgetArgs {
  organizationId: string;
  projectId: string;
  name: string;
  description?: string;
  scope?: BudgetScope;
  totalAmount: string; // Decimal kao string
  currency?: string;
  startDate?: Date;
  endDate?: Date;
  createdByUserId?: string;
}

export async function createBudget(args: CreateBudgetArgs): Promise<string> {
  const project = await prisma.project.findFirst({
    where: { id: args.projectId, organizationId: args.organizationId },
    select: { id: true, defaultCurrency: true },
  });
  if (!project) throw DomainErrors.notFound("Projekat");

  const row = await prisma.projectBudget.create({
    data: {
      organizationId: args.organizationId,
      projectId: args.projectId,
      name: args.name,
      description: args.description ?? null,
      scope: args.scope ?? "PROJECT",
      totalAmount: args.totalAmount,
      currency: args.currency ?? project.defaultCurrency,
      startDate: args.startDate ?? null,
      endDate: args.endDate ?? null,
      createdByUserId: args.createdByUserId ?? null,
    },
  });
  return row.id;
}

export async function activateBudget(args: {
  organizationId: string;
  budgetId: string;
  approvedByUserId?: string;
}): Promise<void> {
  return prisma.$transaction(async (tx) => {
    const budget = await tx.projectBudget.findUnique({
      where: { id: args.budgetId },
      select: { id: true, organizationId: true, projectId: true, status: true },
    });
    if (!budget) throw DomainErrors.notFound("Budžet");
    if (budget.organizationId !== args.organizationId) {
      throw DomainErrors.forbidden("Budžet ne pripada ovoj organizaciji.");
    }
    if (budget.status === "CLOSED") {
      throw DomainErrors.invalidState("Budžet je zatvoren i ne može se aktivirati.");
    }
    // Deaktiviraj druge aktivne budžete istog projekta.
    await tx.projectBudget.updateMany({
      where: {
        organizationId: args.organizationId,
        projectId: budget.projectId,
        isActive: true,
        NOT: { id: budget.id },
      },
      data: { isActive: false },
    });
    await tx.projectBudget.update({
      where: { id: budget.id },
      data: {
        status: "APPROVED",
        isActive: true,
        approvedByUserId: args.approvedByUserId ?? null,
        approvedAt: new Date(),
        version: { increment: 1 },
      },
    });
  });
}

export async function addBudgetLine(args: {
  organizationId: string;
  budgetId: string;
  description: string;
  plannedAmount: string;
  currency?: string;
  categoryId?: string;
  costCenterId?: string;
  phaseKey?: string;
  buildingId?: string;
  notes?: string;
  sortOrder?: number;
}): Promise<string> {
  const budget = await prisma.projectBudget.findUnique({
    where: { id: args.budgetId },
    select: { id: true, organizationId: true, currency: true, status: true },
  });
  if (!budget) throw DomainErrors.notFound("Budžet");
  if (budget.organizationId !== args.organizationId) {
    throw DomainErrors.forbidden("Budžet ne pripada ovoj organizaciji.");
  }
  if (budget.status === "CLOSED") {
    throw DomainErrors.invalidState("Budžet je zatvoren.");
  }
  const row = await prisma.projectBudgetLine.create({
    data: {
      organizationId: args.organizationId,
      budgetId: args.budgetId,
      description: args.description,
      plannedAmount: args.plannedAmount,
      currency: args.currency ?? budget.currency,
      categoryId: args.categoryId ?? null,
      costCenterId: args.costCenterId ?? null,
      phaseKey: args.phaseKey ?? null,
      buildingId: args.buildingId ?? null,
      notes: args.notes ?? null,
      sortOrder: args.sortOrder ?? 0,
    },
  });
  return row.id;
}

export async function listProjectBudgets(args: {
  organizationId: string;
  projectId: string;
}) {
  return prisma.projectBudget.findMany({
    where: {
      organizationId: args.organizationId,
      projectId: args.projectId,
    },
    include: {
      _count: { select: { lines: true } },
    },
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
  });
}

export async function getBudgetWithLines(args: {
  organizationId: string;
  budgetId: string;
}) {
  const budget = await prisma.projectBudget.findUnique({
    where: { id: args.budgetId },
    include: {
      lines: {
        orderBy: { sortOrder: "asc" },
        include: {
          category: true,
          costCenter: true,
        },
      },
    },
  });
  if (!budget) throw DomainErrors.notFound("Budžet");
  if (budget.organizationId !== args.organizationId) {
    throw DomainErrors.forbidden("Budžet ne pripada ovoj organizaciji.");
  }
  return budget;
}
