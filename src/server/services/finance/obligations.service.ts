import "server-only";

import type { ObligationStatus, ReceivableStatus } from "@prisma/client";

import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";

export interface CreateObligationArgs {
  organizationId: string;
  projectId?: string;
  loanId?: string;
  partyId?: string;
  description: string;
  dueDate: Date;
  amount: string;
  currency?: string;
  createdByUserId?: string;
}

export async function createObligation(args: CreateObligationArgs): Promise<string> {
  const row = await prisma.payableObligation.create({
    data: {
      organizationId: args.organizationId,
      projectId: args.projectId ?? null,
      loanId: args.loanId ?? null,
      partyId: args.partyId ?? null,
      description: args.description,
      dueDate: args.dueDate,
      amount: args.amount,
      currency: args.currency ?? "EUR",
      createdByUserId: args.createdByUserId ?? null,
    },
  });
  return row.id;
}

export async function settleObligation(args: {
  organizationId: string;
  obligationId: string;
  settlementNote?: string;
}): Promise<void> {
  const row = await prisma.payableObligation.findUnique({
    where: { id: args.obligationId },
    select: { organizationId: true, status: true },
  });
  if (!row) throw DomainErrors.notFound("Obaveza");
  if (row.organizationId !== args.organizationId) {
    throw DomainErrors.forbidden("Obaveza ne pripada ovoj organizaciji.");
  }
  if (row.status === "SETTLED" || row.status === "WRITTEN_OFF") {
    throw DomainErrors.invalidState("Obaveza je već zatvorena.");
  }
  await prisma.payableObligation.update({
    where: { id: args.obligationId },
    data: {
      status: "SETTLED",
      settledAt: new Date(),
      settlementNote: args.settlementNote ?? null,
    },
  });
}

export async function listObligations(args: {
  organizationId: string;
  projectId?: string;
  status?: ObligationStatus;
}) {
  return prisma.payableObligation.findMany({
    where: {
      organizationId: args.organizationId,
      ...(args.projectId ? { projectId: args.projectId } : {}),
      ...(args.status ? { status: args.status } : {}),
    },
    include: {
      party: { select: { id: true, name: true } },
      loan: { select: { id: true, reference: true, lender: true } },
    },
    orderBy: [{ status: "asc" }, { dueDate: "asc" }],
  });
}

export interface CreateReceivableArgs {
  organizationId: string;
  projectId?: string;
  partyId?: string;
  outgoingInvoiceId?: string;
  description: string;
  amount: string;
  currency?: string;
  expectedDate?: Date;
  createdByUserId?: string;
}

export async function createReceivable(args: CreateReceivableArgs): Promise<string> {
  const row = await prisma.receivable.create({
    data: {
      organizationId: args.organizationId,
      projectId: args.projectId ?? null,
      partyId: args.partyId ?? null,
      outgoingInvoiceId: args.outgoingInvoiceId ?? null,
      description: args.description,
      amount: args.amount,
      currency: args.currency ?? "EUR",
      expectedDate: args.expectedDate ?? null,
      createdByUserId: args.createdByUserId ?? null,
    },
  });
  return row.id;
}

export async function markReceivableReceived(args: {
  organizationId: string;
  receivableId: string;
  receivedAmount: string;
  receivedAt?: Date;
  fullyReceived: boolean;
}): Promise<void> {
  const row = await prisma.receivable.findUnique({
    where: { id: args.receivableId },
    select: { organizationId: true, status: true },
  });
  if (!row) throw DomainErrors.notFound("Potraživanje");
  if (row.organizationId !== args.organizationId) {
    throw DomainErrors.forbidden("Potraživanje ne pripada ovoj organizaciji.");
  }
  if (row.status === "WRITTEN_OFF") {
    throw DomainErrors.invalidState("Potraživanje je otpisano.");
  }
  await prisma.receivable.update({
    where: { id: args.receivableId },
    data: {
      receivedAmount: args.receivedAmount,
      receivedAt: args.receivedAt ?? new Date(),
      status: args.fullyReceived ? "RECEIVED" : "PARTIALLY_RECEIVED",
    },
  });
}

export async function listReceivables(args: {
  organizationId: string;
  projectId?: string;
  status?: ReceivableStatus;
}) {
  return prisma.receivable.findMany({
    where: {
      organizationId: args.organizationId,
      ...(args.projectId ? { projectId: args.projectId } : {}),
      ...(args.status ? { status: args.status } : {}),
    },
    include: {
      party: { select: { id: true, name: true } },
      outgoingInvoice: { select: { id: true, number: true } },
    },
    orderBy: [{ status: "asc" }, { expectedDate: "asc" }],
  });
}
