import "server-only";

import type { OutgoingInvoiceStatus } from "@prisma/client";

import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";

export interface CreateOutgoingInvoiceArgs {
  organizationId: string;
  projectId?: string;
  partyId?: string;
  number: string;
  issueDate: Date;
  dueDate?: Date;
  currency?: string;
  notes?: string;
  issuedByUserId?: string;
  lines: Array<{
    description: string;
    quantity: string;
    unitPrice: string;
    vatRate?: string;
  }>;
}

/**
 * Pravi izlazni dokument sa stavkama u jednoj transakciji. Izračunava
 * `lineTotal` i agregate (`subtotal`, `vatAmount`, `totalAmount`) iz
 * stavki — ne prihvatamo direktne iznose da bi UI i backend ostali
 * konzistentni.
 */
export async function createOutgoingInvoice(
  args: CreateOutgoingInvoiceArgs,
): Promise<string> {
  if (args.lines.length === 0) {
    throw DomainErrors.validation("Dokument mora imati bar jednu stavku.");
  }

  const currency = args.currency ?? "EUR";
  const computedLines = args.lines.map((line, idx) => {
    const qty = Number(line.quantity);
    const price = Number(line.unitPrice);
    const net = qty * price;
    const vatRate = line.vatRate ? Number(line.vatRate) : 0;
    const vat = net * (vatRate / 100);
    return {
      description: line.description,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      vatRate: line.vatRate ?? "0",
      lineTotal: (net + vat).toFixed(2),
      sortOrder: idx,
      _netAmount: net,
      _vatAmount: vat,
    };
  });

  const subtotal = computedLines.reduce((s, l) => s + l._netAmount, 0).toFixed(2);
  const vatAmount = computedLines.reduce((s, l) => s + l._vatAmount, 0).toFixed(2);
  const totalAmount = (Number(subtotal) + Number(vatAmount)).toFixed(2);

  try {
    return await prisma.$transaction(async (tx) => {
      const invoice = await tx.outgoingInvoice.create({
        data: {
          organizationId: args.organizationId,
          projectId: args.projectId ?? null,
          partyId: args.partyId ?? null,
          number: args.number,
          issueDate: args.issueDate,
          dueDate: args.dueDate ?? null,
          currency,
          subtotal,
          vatAmount,
          totalAmount,
          notes: args.notes ?? null,
          issuedByUserId: args.issuedByUserId ?? null,
        },
      });
      await tx.outgoingInvoiceLine.createMany({
        data: computedLines.map((line) => ({
          organizationId: args.organizationId,
          invoiceId: invoice.id,
          description: line.description,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          vatRate: line.vatRate,
          lineTotal: line.lineTotal,
          sortOrder: line.sortOrder,
        })),
      });
      return invoice.id;
    });
  } catch (err) {
    if ((err as { code?: string }).code === "P2002") {
      throw DomainErrors.conflict(
        `Dokument sa brojem "${args.number}" već postoji.`,
      );
    }
    throw err;
  }
}

export async function updateInvoiceStatus(args: {
  organizationId: string;
  invoiceId: string;
  status: OutgoingInvoiceStatus;
}): Promise<void> {
  const inv = await prisma.outgoingInvoice.findUnique({
    where: { id: args.invoiceId },
    select: { organizationId: true, status: true },
  });
  if (!inv) throw DomainErrors.notFound("Dokument");
  if (inv.organizationId !== args.organizationId) {
    throw DomainErrors.forbidden("Dokument ne pripada ovoj organizaciji.");
  }
  await prisma.outgoingInvoice.update({
    where: { id: args.invoiceId },
    data: { status: args.status },
  });
}

export async function listOutgoingInvoices(args: {
  organizationId: string;
  projectId?: string;
  status?: OutgoingInvoiceStatus;
}) {
  return prisma.outgoingInvoice.findMany({
    where: {
      organizationId: args.organizationId,
      ...(args.projectId ? { projectId: args.projectId } : {}),
      ...(args.status ? { status: args.status } : {}),
    },
    include: {
      party: { select: { id: true, name: true } },
      project: { select: { id: true, name: true } },
    },
    orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }],
  });
}
