import "server-only";
import type { Prisma } from "@prisma/client";

import { prisma } from "@/server/db/prisma";

export const DOCUMENT_LIBRARY_CATEGORIES = [
  "PROJECT",
  "UNIT",
  "BUYER",
  "RESERVATION",
  "SALE",
  "PAYMENT",
  "AGENCY",
  "COMMISSION",
  "INVOICE",
  "KYC",
  "BUILDING",
  "TICKET",
  "ASSEMBLY",
  "DUES",
  "OTHER",
] as const;

export function libraryCategory(
  value: string | undefined,
): (typeof DOCUMENT_LIBRARY_CATEGORIES)[number] | null {
  const trimmed = (value ?? "").trim();
  return (DOCUMENT_LIBRARY_CATEGORIES as readonly string[]).includes(trimmed)
    ? (trimmed as (typeof DOCUMENT_LIBRARY_CATEGORIES)[number])
    : null;
}

export function buyerDisplayName(buyer: {
  firstName: string;
  lastName: string;
  legalName: string | null;
  entityType: string;
}) {
  if (buyer.entityType === "LEGAL" && buyer.legalName?.trim()) return buyer.legalName.trim();
  return `${buyer.firstName} ${buyer.lastName}`.trim();
}

function none(): Prisma.DocumentWhereInput {
  return { id: { in: [] } };
}

function entityIn(entityType: string, ids: string[]): Prisma.DocumentWhereInput | null {
  if (ids.length === 0) return null;
  return { entityType, entityId: { in: ids } };
}

function anyOf(parts: Array<Prisma.DocumentWhereInput | null>): Prisma.DocumentWhereInput {
  const items = parts.filter((part): part is Prisma.DocumentWhereInput => part != null);
  if (items.length === 0) return none();
  if (items.length === 1) return items[0]!;
  return { OR: items };
}

async function saleAndReservationIds(
  saleWhere: Prisma.SaleWhereInput,
  reservationWhere: Prisma.ReservationWhereInput,
) {
  const [sales, reservations] = await Promise.all([
    prisma.sale.findMany({ where: saleWhere, select: { id: true } }),
    prisma.reservation.findMany({ where: reservationWhere, select: { id: true } }),
  ]);
  return {
    saleIds: sales.map((row) => row.id),
    reservationIds: reservations.map((row) => row.id),
  };
}

/**
 * Files stored on a sale or reservation belong to that unit, project, and
 * buyer even though the row itself points at the sale. The library filter
 * follows that link so a contract shows up with the apartment and the buyer.
 */
export async function documentLibraryScope(input: {
  organizationId: string;
  projectId: string;
  unitId: string;
  buyerId: string;
}): Promise<Prisma.DocumentWhereInput | null> {
  const projectId = input.projectId.trim();
  const unitId = input.unitId.trim();
  const buyerId = input.buyerId.trim();
  if (!projectId && !unitId && !buyerId) return null;

  let place: Prisma.DocumentWhereInput | null = null;
  if (unitId) {
    const unit = await prisma.unit.findFirst({
      where: {
        id: unitId,
        organizationId: input.organizationId,
        ...(projectId ? { projectId } : {}),
      },
      select: { id: true },
    });
    if (!unit) return none();
    const related = await saleAndReservationIds(
      { organizationId: input.organizationId, unitId: unit.id },
      { organizationId: input.organizationId, unitId: unit.id },
    );
    place = anyOf([
      { entityType: "Unit", entityId: unit.id },
      entityIn("Sale", related.saleIds),
      entityIn("Reservation", related.reservationIds),
    ]);
  } else if (projectId) {
    const project = await prisma.project.findFirst({
      where: { id: projectId, organizationId: input.organizationId },
      select: { id: true },
    });
    if (!project) return none();
    const [units, related] = await Promise.all([
      prisma.unit.findMany({
        where: { organizationId: input.organizationId, projectId: project.id },
        select: { id: true },
      }),
      saleAndReservationIds(
        { organizationId: input.organizationId, projectId: project.id },
        { organizationId: input.organizationId, projectId: project.id },
      ),
    ]);
    place = anyOf([
      { entityType: "Project", entityId: project.id },
      entityIn(
        "Unit",
        units.map((row) => row.id),
      ),
      entityIn("Sale", related.saleIds),
      entityIn("Reservation", related.reservationIds),
    ]);
  }

  let person: Prisma.DocumentWhereInput | null = null;
  if (buyerId) {
    const buyer = await prisma.buyer.findFirst({
      where: { id: buyerId, organizationId: input.organizationId, anonymizedAt: null },
      select: { id: true },
    });
    if (!buyer) return none();
    const related = await saleAndReservationIds(
      { organizationId: input.organizationId, buyerId: buyer.id },
      { organizationId: input.organizationId, buyerId: buyer.id },
    );
    person = anyOf([
      { entityType: "Buyer", entityId: buyer.id },
      entityIn("Sale", related.saleIds),
      entityIn("Reservation", related.reservationIds),
    ]);
  }

  if (place && person) return { AND: [place, person] };
  return place ?? person;
}

export interface DocumentSubject {
  label: string;
  href: string | null;
}

export async function documentSubjects(
  organizationId: string,
  docs: Array<{ id: string; entityType: string; entityId: string }>,
): Promise<Record<string, DocumentSubject>> {
  const ids = (type: string) => [
    ...new Set(docs.filter((doc) => doc.entityType === type).map((doc) => doc.entityId)),
  ];
  const projectIds = ids("Project");
  const unitIds = ids("Unit");
  const buyerIds = ids("Buyer");
  const saleIds = ids("Sale");
  const reservationIds = ids("Reservation");

  const [projects, units, buyers, sales, reservations] = await Promise.all([
    projectIds.length
      ? prisma.project.findMany({
          where: { organizationId, id: { in: projectIds } },
          select: { id: true, name: true },
        })
      : [],
    unitIds.length
      ? prisma.unit.findMany({
          where: { organizationId, id: { in: unitIds } },
          select: { id: true, code: true, project: { select: { name: true } } },
        })
      : [],
    buyerIds.length
      ? prisma.buyer.findMany({
          where: { organizationId, id: { in: buyerIds } },
          select: { id: true, firstName: true, lastName: true, legalName: true, entityType: true },
        })
      : [],
    saleIds.length
      ? prisma.sale.findMany({
          where: { organizationId, id: { in: saleIds } },
          select: {
            id: true,
            unit: { select: { code: true } },
            buyer: {
              select: { firstName: true, lastName: true, legalName: true, entityType: true },
            },
          },
        })
      : [],
    reservationIds.length
      ? prisma.reservation.findMany({
          where: { organizationId, id: { in: reservationIds } },
          select: {
            id: true,
            unit: { select: { code: true } },
            buyer: {
              select: { firstName: true, lastName: true, legalName: true, entityType: true },
            },
          },
        })
      : [],
  ]);

  const projectName = new Map(projects.map((row) => [row.id, row.name]));
  const unitLabel = new Map(units.map((row) => [row.id, `${row.code} · ${row.project.name}`]));
  const buyerName = new Map(buyers.map((row) => [row.id, buyerDisplayName(row)]));
  const saleLabel = new Map(
    sales.map((row) => [row.id, `${row.unit.code} · ${buyerDisplayName(row.buyer)}`]),
  );
  const reservationLabel = new Map(
    reservations.map((row) => [row.id, `${row.unit.code} · ${buyerDisplayName(row.buyer)}`]),
  );

  const subjects: Record<string, DocumentSubject> = {};
  for (const doc of docs) {
    if (doc.entityType === "Project") {
      const label = projectName.get(doc.entityId);
      subjects[doc.id] = label
        ? { label, href: `/projekti/${doc.entityId}` }
        : { label: "-", href: null };
    } else if (doc.entityType === "Unit") {
      const label = unitLabel.get(doc.entityId);
      subjects[doc.id] = label
        ? { label, href: `/jedinice/${doc.entityId}` }
        : { label: "-", href: null };
    } else if (doc.entityType === "Buyer") {
      const label = buyerName.get(doc.entityId);
      subjects[doc.id] = label
        ? { label, href: `/kupci/${doc.entityId}` }
        : { label: "-", href: null };
    } else if (doc.entityType === "Sale") {
      const label = saleLabel.get(doc.entityId);
      subjects[doc.id] = label
        ? { label, href: `/prodaje/${doc.entityId}` }
        : { label: "-", href: null };
    } else if (doc.entityType === "Reservation") {
      const label = reservationLabel.get(doc.entityId);
      subjects[doc.id] = label
        ? { label, href: `/rezervacije/${doc.entityId}` }
        : { label: "-", href: null };
    } else {
      subjects[doc.id] = { label: "-", href: null };
    }
  }
  return subjects;
}
