import "server-only";

import type { LoanKind } from "@prisma/client";

import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";

export interface CreateLoanArgs {
  organizationId: string;
  projectId?: string;
  parcelId?: string;
  partyId?: string;
  kind?: LoanKind;
  reference: string;
  lender: string;
  principalAmount: string;
  currency?: string;
  interestRate?: string;
  startDate: Date;
  endDate?: Date;
  notes?: string;
  createdByUserId?: string;
}

export async function createLoan(args: CreateLoanArgs): Promise<string> {
  try {
    const row = await prisma.loan.create({
      data: {
        organizationId: args.organizationId,
        projectId: args.projectId ?? null,
        parcelId: args.parcelId ?? null,
        partyId: args.partyId ?? null,
        kind: args.kind ?? "BANK_LOAN",
        reference: args.reference,
        lender: args.lender,
        principalAmount: args.principalAmount,
        currency: args.currency ?? "EUR",
        interestRate: args.interestRate ?? null,
        startDate: args.startDate,
        endDate: args.endDate ?? null,
        notes: args.notes ?? null,
        createdByUserId: args.createdByUserId ?? null,
      },
    });
    return row.id;
  } catch (err) {
    if ((err as { code?: string }).code === "P2002") {
      throw DomainErrors.conflict(`Kredit sa oznakom "${args.reference}" već postoji.`);
    }
    throw err;
  }
}

export async function recordLoanPayment(args: {
  organizationId: string;
  loanId: string;
  paidAt: Date;
  principalPart: string;
  interestPart?: string;
  feesPart?: string;
  currency?: string;
  reference?: string;
  notes?: string;
  createdByUserId?: string;
}): Promise<string> {
  const loan = await prisma.loan.findUnique({
    where: { id: args.loanId },
    select: { organizationId: true, currency: true, status: true },
  });
  if (!loan) throw DomainErrors.notFound("Kredit");
  if (loan.organizationId !== args.organizationId) {
    throw DomainErrors.forbidden("Kredit ne pripada ovoj organizaciji.");
  }
  if (loan.status === "PAID_OFF" || loan.status === "CANCELED") {
    throw DomainErrors.invalidState("Kredit je zatvoren — nova uplata nije dozvoljena.");
  }
  const row = await prisma.loanPayment.create({
    data: {
      organizationId: args.organizationId,
      loanId: args.loanId,
      paidAt: args.paidAt,
      principalPart: args.principalPart,
      interestPart: args.interestPart ?? "0",
      feesPart: args.feesPart ?? "0",
      currency: args.currency ?? loan.currency,
      reference: args.reference ?? null,
      notes: args.notes ?? null,
      createdByUserId: args.createdByUserId ?? null,
    },
  });
  return row.id;
}

export async function listLoans(args: {
  organizationId: string;
  projectId?: string;
  includeClosed?: boolean;
}) {
  return prisma.loan.findMany({
    where: {
      organizationId: args.organizationId,
      ...(args.projectId ? { projectId: args.projectId } : {}),
      ...(args.includeClosed
        ? {}
        : { status: { in: ["ACTIVE", "DEFAULTED"] } }),
    },
    include: {
      _count: { select: { payments: true, obligations: true } },
    },
    orderBy: [{ status: "asc" }, { startDate: "desc" }],
  });
}

/**
 * Preostali glavni dug — principal minus zbir svih principalPart-ova iz
 * `loan_payment`. Vraća po valuti u kojoj je kredit izdat.
 */
export async function remainingPrincipal(args: {
  organizationId: string;
  loanId: string;
}): Promise<{ currency: string; remaining: string }> {
  const loan = await prisma.loan.findUnique({
    where: { id: args.loanId },
    select: { organizationId: true, currency: true, principalAmount: true },
  });
  if (!loan) throw DomainErrors.notFound("Kredit");
  if (loan.organizationId !== args.organizationId) {
    throw DomainErrors.forbidden("Kredit ne pripada ovoj organizaciji.");
  }
  const sum = await prisma.loanPayment.aggregate({
    where: { loanId: args.loanId, currency: loan.currency },
    _sum: { principalPart: true },
  });
  const paid = Number(sum._sum.principalPart?.toString() ?? "0");
  const principal = Number(loan.principalAmount.toString());
  return {
    currency: loan.currency,
    remaining: (principal - paid).toFixed(2),
  };
}
