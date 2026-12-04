import "server-only";
import type { Prisma, UnitStatus, UnitType } from "@prisma/client";
import Decimal from "decimal.js";

import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";
import { recordAudit } from "@/server/audit/audit";
import { roomFacts, type RoomFacts } from "@/lib/units/room-catalog";
import { cleanRooms, sumRooms, unitKeepsRooms, type RoomMeasure } from "@/lib/units/rooms";
import { totalFromPricePerSquareMeter } from "@/server/services/unit-price";
import { assertQuota } from "@/server/services/quotas.service";

/**
 * Units service.
 *
 * Rules enforced here:
 *   - unique `(projectId, code)` per project (schema-level).
 *   - Any price change writes a `UnitPriceHistory` row inside a transaction.
 *   - Any status change goes through `changeUnitStatus`, which writes a
 *     `UnitStatusHistory` row and enforces the allowed transition graph.
 *   - Optimistic concurrency: mutations bump `version` and callers may pass
 *     an expected version.
 *   - Quota enforcement on create.
 *   - Audit on every mutation.
 */

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export interface ListUnitsInput {
  organizationId: string;
  page: number;
  pageSize: number;
  search?: string;
  projectId?: string;
  buildingId?: string;
  entranceId?: string;
  floorId?: string;
  status?: UnitStatus[];
  type?: UnitType[];
  priceMin?: number;
  priceMax?: number;
  areaMin?: number;
  areaMax?: number;
  bedroomsMin?: number;
  bedroomsMax?: number;
  bathrooms?: number;
  hasTerrace?: boolean;
  hasGarden?: boolean;
  activeOnly?: boolean;
  sort?: { field: string; direction: "asc" | "desc" };
}

export interface CreateUnitInput {
  organizationId: string;
  actorUserId: string;
  projectId: string;
  buildingId?: string | null;
  entranceId?: string | null;
  floorId?: string | null;
  code: string;
  type: UnitType;
  status?: UnitStatus;
  structure?: string | null;
  roomCount?: number | null;
  totalArea: number;
  internalArea?: number | null;
  terraceArea?: number | null;
  gardenArea?: number | null;
  orientation?: string | null;
  basePrice: number | null;
  finalPrice?: number | null;
  /** When set, the total (`basePrice`) becomes area × this amount. */
  pricePerSquareMeter?: number | null;
  currency?: string;
  vatRate?: number | null;
  vatIncluded?: boolean;
  bedrooms?: number | null;
  bathrooms?: number | null;
  hasTerrace?: boolean;
  hasGarden?: boolean;
  publicDescription?: string | null;
  internalNotes?: string | null;
  externalReference?: string | null;
  isVisibleToAgencies?: boolean;
  /** When set on an apartment or a house, a non-empty list replaces the total area. */
  rooms?: RoomMeasure[];
}

export interface UpdateUnitInput {
  organizationId: string;
  actorUserId: string;
  unitId: string;
  expectedVersion?: number;
  patch: Partial<
    Omit<CreateUnitInput, "organizationId" | "actorUserId" | "projectId" | "code" | "rooms">
  >;
  /** Replace the room list. Omitted leaves the existing rooms alone. */
  rooms?: RoomMeasure[];
  priceChangeReason?: string;
}

// -----------------------------------------------------------------------------
// Status transition matrix
// -----------------------------------------------------------------------------

// Allowed transitions. Everything else must be rejected with a Serbian
// message. Coupled tightly with reservation/sale flow (Phases 3 & 5).
const ALLOWED_STATUS_TRANSITIONS: Record<UnitStatus, UnitStatus[]> = {
  AVAILABLE: ["ON_HOLD", "RESERVED", "BLOCKED", "NOT_FOR_SALE"],
  ON_HOLD: ["AVAILABLE", "RESERVED", "BLOCKED", "NOT_FOR_SALE"],
  RESERVED: ["AVAILABLE", "DEPOSIT_PAID", "CONTRACTED", "BLOCKED"],
  DEPOSIT_PAID: ["CONTRACTED", "RESERVED", "AVAILABLE"],
  CONTRACTED: ["SOLD", "AVAILABLE"],
  SOLD: ["AVAILABLE"],
  BLOCKED: ["AVAILABLE", "NOT_FOR_SALE"],
  NOT_FOR_SALE: ["AVAILABLE"],
};

function toDecimalOrNull(value: number | undefined | null): Decimal | null {
  if (value == null) return null;
  return new Decimal(value);
}

function factsFromRooms(facts: RoomFacts) {
  return {
    terraceArea: facts.terraceArea != null ? new Decimal(facts.terraceArea) : null,
    gardenArea: facts.gardenArea != null ? new Decimal(facts.gardenArea) : null,
    bathrooms: facts.bathrooms,
    hasTerrace: facts.hasTerrace,
    hasGarden: facts.hasGarden,
    ...(facts.bedrooms > 0 ? { bedrooms: facts.bedrooms } : {}),
  };
}

function pricePerSquareMeter(
  price: Decimal | null,
  area: Decimal | null | undefined,
): Decimal | null {
  if (!price || !area || area.isZero()) return null;
  return price.div(area).toDecimalPlaces(2);
}

const ALLOWED_UNIT_SORT_FIELDS = new Set(["createdAt", "code", "status", "basePrice", "totalArea"]);

function resolveUnitOrderBy(sort: ListUnitsInput["sort"]): Prisma.UnitOrderByWithRelationInput {
  if (!sort || !ALLOWED_UNIT_SORT_FIELDS.has(sort.field)) {
    return { createdAt: "desc" };
  }
  return {
    [sort.field]: sort.direction,
  } as Prisma.UnitOrderByWithRelationInput;
}

// -----------------------------------------------------------------------------
// Public API
// -----------------------------------------------------------------------------

export async function listUnits(input: ListUnitsInput) {
  const where: Prisma.UnitWhereInput = {
    organizationId: input.organizationId,
    ...(input.projectId ? { projectId: input.projectId } : {}),
    ...(input.buildingId ? { buildingId: input.buildingId } : {}),
    ...(input.entranceId ? { entranceId: input.entranceId } : {}),
    ...(input.floorId ? { floorId: input.floorId } : {}),
    ...(input.status?.length ? { status: { in: input.status } } : {}),
    ...(input.type?.length ? { type: { in: input.type } } : {}),
    ...(input.activeOnly ? { archivedAt: null } : {}),
    ...(input.priceMin != null || input.priceMax != null
      ? {
          basePrice: {
            ...(input.priceMin != null ? { gte: input.priceMin } : {}),
            ...(input.priceMax != null ? { lte: input.priceMax } : {}),
          },
        }
      : {}),
    ...(input.areaMin != null || input.areaMax != null
      ? {
          totalArea: {
            ...(input.areaMin != null ? { gte: input.areaMin } : {}),
            ...(input.areaMax != null ? { lte: input.areaMax } : {}),
          },
        }
      : {}),
    ...(input.bedroomsMin != null || input.bedroomsMax != null
      ? {
          bedrooms: {
            ...(input.bedroomsMin != null ? { gte: input.bedroomsMin } : {}),
            ...(input.bedroomsMax != null ? { lte: input.bedroomsMax } : {}),
          },
        }
      : {}),
    ...(input.bathrooms != null ? { bathrooms: input.bathrooms } : {}),
    ...(input.hasTerrace != null ? { hasTerrace: input.hasTerrace } : {}),
    ...(input.hasGarden != null ? { hasGarden: input.hasGarden } : {}),
    ...(input.search
      ? {
          OR: [
            { code: { contains: input.search, mode: "insensitive" } },
            { externalReference: { contains: input.search, mode: "insensitive" } },
            { project: { name: { contains: input.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.unit.count({ where }),
    prisma.unit.findMany({
      where,
      orderBy: resolveUnitOrderBy(input.sort),
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
      include: {
        project: { select: { id: true, name: true, code: true } },
        building: { select: { id: true, name: true, code: true } },
        entrance: { select: { id: true, name: true, code: true } },
        floor: { select: { id: true, label: true } },
        sales: {
          where: { status: { not: "CANCELED" } },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: {
            buyer: {
              select: { id: true, firstName: true, lastName: true, legalName: true },
            },
          },
        },
        reservations: {
          where: { status: { in: ["REQUESTED", "APPROVED"] } },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: {
            buyer: {
              select: { id: true, firstName: true, lastName: true, legalName: true },
            },
          },
        },
      },
    }),
  ]);
  return {
    items: rows.map((row) => {
      const buyer = row.sales[0]?.buyer ?? row.reservations[0]?.buyer ?? null;
      return { ...row, buyer };
    }),
    total,
  };
}

export async function getUnitById(organizationId: string, unitId: string) {
  const unit = await prisma.unit.findFirst({
    where: { id: unitId, organizationId },
    include: {
      project: true,
      building: true,
      entrance: true,
      floor: true,
      priceHistory: {
        orderBy: { changedAt: "desc" },
        take: 30,
        include: {
          changedByUser: { select: { id: true, name: true, email: true } },
        },
      },
      statusHistory: {
        orderBy: { changedAt: "desc" },
        take: 30,
        include: {
          changedByUser: { select: { id: true, name: true, email: true } },
        },
      },
      rooms: { orderBy: { sortOrder: "asc" } },
      reservations: {
        orderBy: { createdAt: "desc" },
        take: 10,
      },
    },
  });
  if (!unit) throw DomainErrors.notFound("Jedinica");
  return unit;
}

export async function createUnit(input: CreateUnitInput) {
  await assertQuota(input.organizationId, "units");

  // Verify project + optional structural refs are owned by tenant.
  const project = await prisma.project.findFirst({
    where: { id: input.projectId, organizationId: input.organizationId },
    select: { id: true, archivedAt: true },
  });
  if (!project) throw DomainErrors.notFound("Projekat");
  if (project.archivedAt) {
    throw DomainErrors.invalidState("Ne možete dodavati jedinice u arhivirani projekat.");
  }

  const dup = await prisma.unit.findFirst({
    where: { projectId: input.projectId, code: input.code },
    select: { id: true },
  });
  if (dup) {
    throw DomainErrors.conflict(`Jedinica sa šifrom "${input.code}" već postoji u ovom projektu.`);
  }

  const keptRooms = unitKeepsRooms(input.type) ? cleanRooms(input.rooms ?? []) : [];
  const roomSum = keptRooms.length > 0 ? sumRooms(keptRooms) : null;
  const facts = keptRooms.length > 0 ? roomFacts(keptRooms) : null;
  const totalArea = roomSum != null ? new Decimal(roomSum) : new Decimal(input.totalArea);
  const enteredPerM2 = toDecimalOrNull(input.pricePerSquareMeter);
  const basePrice =
    enteredPerM2 != null
      ? totalFromPricePerSquareMeter(enteredPerM2, totalArea)
      : input.basePrice == null
        ? null
        : new Decimal(input.basePrice);
  const ppsm = enteredPerM2 ?? pricePerSquareMeter(basePrice, totalArea);
  const finalPrice =
    ppsm != null && !totalArea.isZero() ? totalFromPricePerSquareMeter(ppsm, totalArea) : basePrice;

  const created = await prisma.$transaction(async (tx) => {
    const unit = await tx.unit.create({
      data: {
        organizationId: input.organizationId,
        projectId: input.projectId,
        buildingId: input.buildingId ?? null,
        entranceId: input.entranceId ?? null,
        floorId: input.floorId ?? null,
        code: input.code,
        type: input.type,
        status: input.status ?? "AVAILABLE",
        structure: input.structure ?? null,
        roomCount: input.roomCount ?? null,
        totalArea,
        internalArea: toDecimalOrNull(input.internalArea),
        terraceArea: facts ? factsFromRooms(facts).terraceArea : toDecimalOrNull(input.terraceArea),
        gardenArea: facts ? factsFromRooms(facts).gardenArea : toDecimalOrNull(input.gardenArea),
        orientation: input.orientation ?? null,
        basePrice,
        finalPrice,
        pricePerSquareMeter: ppsm,
        currency: input.currency ?? "EUR",
        vatRate: toDecimalOrNull(input.vatRate),
        vatIncluded: input.vatIncluded ?? false,
        bedrooms: facts && facts.bedrooms > 0 ? facts.bedrooms : (input.bedrooms ?? null),
        bathrooms: facts ? facts.bathrooms : (input.bathrooms ?? null),
        hasTerrace: facts ? facts.hasTerrace : (input.hasTerrace ?? false),
        hasGarden: facts ? facts.hasGarden : (input.hasGarden ?? false),
        publicDescription: input.publicDescription ?? null,
        internalNotes: input.internalNotes ?? null,
        externalReference: input.externalReference ?? null,
        isVisibleToAgencies: input.isVisibleToAgencies ?? false,
      },
    });
    if (keptRooms.length > 0) {
      await tx.unitRoom.createMany({
        data: keptRooms.map((room, index) => ({
          organizationId: input.organizationId,
          unitId: unit.id,
          name: room.name,
          area: new Decimal(room.area).toDecimalPlaces(2),
          sortOrder: index,
        })),
      });
    }
    return unit;
  });

  await recordAudit({
    action: "unit.created",
    entityType: "Unit",
    entityId: created.id,
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    newValues: {
      code: created.code,
      projectId: created.projectId,
      type: created.type,
      basePrice: created.basePrice?.toString() ?? null,
    },
  });

  return created;
}

export async function updateUnit(input: UpdateUnitInput) {
  const existing = await prisma.unit.findFirst({
    where: { id: input.unitId, organizationId: input.organizationId },
  });
  if (!existing) throw DomainErrors.notFound("Jedinica");

  if (input.expectedVersion != null && existing.version !== input.expectedVersion) {
    throw DomainErrors.optimisticLock();
  }

  const enteredPerM2 =
    input.patch.pricePerSquareMeter !== undefined
      ? toDecimalOrNull(input.patch.pricePerSquareMeter)
      : undefined;
  const perM2Changed =
    enteredPerM2 !== undefined &&
    (enteredPerM2 == null
      ? existing.pricePerSquareMeter != null
      : existing.pricePerSquareMeter == null ||
        !enteredPerM2.eq(existing.pricePerSquareMeter as Decimal));

  const nextType = input.patch.type ?? existing.type;
  const cleanedRooms = input.rooms ? cleanRooms(input.rooms) : null;
  const roomSum = cleanedRooms && unitKeepsRooms(nextType) ? sumRooms(cleanedRooms) : null;
  const facts =
    cleanedRooms && unitKeepsRooms(nextType) && cleanedRooms.length > 0
      ? roomFacts(cleanedRooms)
      : null;
  const fromRooms = facts ? factsFromRooms(facts) : null;
  const newTotalArea =
    roomSum != null
      ? new Decimal(roomSum)
      : input.patch.totalArea != null
        ? new Decimal(input.patch.totalArea)
        : (existing.totalArea as Decimal);
  const areaChanged =
    input.patch.totalArea != null && !newTotalArea.eq(existing.totalArea as Decimal);
  let newBase: Decimal | null =
    input.patch.basePrice != null
      ? new Decimal(input.patch.basePrice)
      : existing.basePrice != null
        ? new Decimal(existing.basePrice.toString())
        : null;
  let ppsm: Decimal | null;

  if (perM2Changed && enteredPerM2) {
    newBase = totalFromPricePerSquareMeter(enteredPerM2, newTotalArea);
    ppsm = enteredPerM2.toDecimalPlaces(2);
  } else if (
    !perM2Changed &&
    areaChanged &&
    existing.pricePerSquareMeter &&
    newBase != null &&
    (input.patch.basePrice == null ||
      new Decimal(input.patch.basePrice).eq(
        totalFromPricePerSquareMeter(existing.pricePerSquareMeter as Decimal, newTotalArea),
      ))
  ) {
    ppsm = existing.pricePerSquareMeter as Decimal;
    newBase = totalFromPricePerSquareMeter(ppsm, newTotalArea);
  } else {
    ppsm = pricePerSquareMeter(newBase, newTotalArea);
  }

  const explicitBaseChanged =
    input.patch.basePrice != null &&
    (existing.basePrice == null ||
      !new Decimal(input.patch.basePrice).eq(existing.basePrice as Decimal));
  const priceInputsTouched = perM2Changed || areaChanged || explicitBaseChanged;
  const newFinal = priceInputsTouched
    ? ppsm != null && !newTotalArea.isZero()
      ? totalFromPricePerSquareMeter(ppsm, newTotalArea)
      : newBase
    : (existing.finalPrice as Decimal | null);

  const baseChanged =
    (newBase == null) !== (existing.basePrice == null) ||
    (newBase != null && existing.basePrice != null && !newBase.eq(existing.basePrice as Decimal));

  const finalChanged =
    priceInputsTouched &&
    ((newFinal == null) !== (existing.finalPrice == null) ||
      (newFinal != null &&
        existing.finalPrice != null &&
        !newFinal.eq(existing.finalPrice as Decimal)));

  const priceChanged = perM2Changed || baseChanged || finalChanged;

  if (priceChanged && !input.priceChangeReason?.trim()) {
    throw DomainErrors.badRequest("Razlog promene cene je obavezan.");
  }

  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.unit.update({
      where: { id: input.unitId },
      data: {
        // Use `!== undefined` (not `??`) so explicit `null` clears nullable fields.
        buildingId: input.patch.buildingId !== undefined ? input.patch.buildingId : undefined,
        entranceId: input.patch.entranceId !== undefined ? input.patch.entranceId : undefined,
        floorId: input.patch.floorId !== undefined ? input.patch.floorId : undefined,
        type: input.patch.type ?? undefined,
        structure: input.patch.structure !== undefined ? input.patch.structure : undefined,
        roomCount: input.patch.roomCount !== undefined ? input.patch.roomCount : undefined,
        totalArea: roomSum != null || input.patch.totalArea != null ? newTotalArea : undefined,
        internalArea:
          input.patch.internalArea !== undefined
            ? input.patch.internalArea != null
              ? new Decimal(input.patch.internalArea)
              : null
            : undefined,
        terraceArea: fromRooms
          ? fromRooms.terraceArea
          : input.patch.terraceArea !== undefined
            ? input.patch.terraceArea != null
              ? new Decimal(input.patch.terraceArea)
              : null
            : undefined,
        gardenArea: fromRooms
          ? fromRooms.gardenArea
          : input.patch.gardenArea !== undefined
            ? input.patch.gardenArea != null
              ? new Decimal(input.patch.gardenArea)
              : null
            : undefined,
        orientation: input.patch.orientation !== undefined ? input.patch.orientation : undefined,
        basePrice: baseChanged ? newBase : undefined,
        finalPrice: priceInputsTouched ? newFinal : undefined,
        pricePerSquareMeter: ppsm,
        currency: input.patch.currency ?? undefined,
        vatRate:
          input.patch.vatRate !== undefined ? toDecimalOrNull(input.patch.vatRate) : undefined,
        vatIncluded: input.patch.vatIncluded ?? undefined,
        bedrooms:
          fromRooms && facts && facts.bedrooms > 0
            ? facts.bedrooms
            : input.patch.bedrooms !== undefined
              ? input.patch.bedrooms
              : undefined,
        bathrooms: fromRooms
          ? fromRooms.bathrooms
          : input.patch.bathrooms !== undefined
            ? input.patch.bathrooms
            : undefined,
        hasTerrace: fromRooms ? fromRooms.hasTerrace : (input.patch.hasTerrace ?? undefined),
        hasGarden: fromRooms ? fromRooms.hasGarden : (input.patch.hasGarden ?? undefined),
        publicDescription:
          input.patch.publicDescription !== undefined ? input.patch.publicDescription : undefined,
        internalNotes:
          input.patch.internalNotes !== undefined ? input.patch.internalNotes : undefined,
        externalReference:
          input.patch.externalReference !== undefined ? input.patch.externalReference : undefined,
        isVisibleToAgencies: input.patch.isVisibleToAgencies ?? undefined,
        version: { increment: 1 },
      },
    });

    if (input.rooms) {
      await tx.unitRoom.deleteMany({
        where: { unitId: input.unitId, organizationId: input.organizationId },
      });
      const kept = unitKeepsRooms(nextType) ? cleanRooms(input.rooms) : [];
      if (kept.length > 0) {
        await tx.unitRoom.createMany({
          data: kept.map((room, index) => ({
            organizationId: input.organizationId,
            unitId: input.unitId,
            name: room.name,
            area: new Decimal(room.area).toDecimalPlaces(2),
            sortOrder: index,
          })),
        });
      }
    }

    if (priceChanged) {
      await tx.unitPriceHistory.create({
        data: {
          organizationId: input.organizationId,
          unitId: input.unitId,
          previousBasePrice: existing.basePrice ?? null,
          newBasePrice: newBase,
          previousFinalPrice: existing.finalPrice ?? null,
          newFinalPrice: newFinal ?? null,
          currency: existing.currency,
          reason: input.priceChangeReason ?? null,
          changedByUserId: input.actorUserId,
        },
      });
    }

    return updated;
  });

  await recordAudit({
    action: priceChanged ? "unit.price_changed" : "unit.updated",
    entityType: "Unit",
    entityId: result.id,
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    previousValues: priceChanged
      ? {
          basePrice: existing.basePrice?.toString() ?? null,
          finalPrice: existing.finalPrice?.toString() ?? null,
        }
      : undefined,
    newValues: priceChanged
      ? {
          basePrice: newBase?.toString() ?? null,
          finalPrice: newFinal?.toString() ?? null,
        }
      : { patchKeys: Object.keys(input.patch) },
  });

  return result;
}

/**
 * UnitStatusService - sole authorized path for changing `unit.status`.
 *
 * The reservation & sale services (Phases 3 & 5) call into this function
 * from inside their own transactions to keep everything consistent. All
 * transitions must be listed in `ALLOWED_STATUS_TRANSITIONS`, otherwise
 * an `INVALID_STATE` domain error is raised.
 */
export async function changeUnitStatus(input: {
  organizationId: string;
  actorUserId: string;
  unitId: string;
  newStatus: UnitStatus;
  reason?: string;
  tx?: Prisma.TransactionClient;
  allowOverride?: boolean; // skip transition check (super_admin/reopen_sold)
}) {
  const client = input.tx ?? prisma;
  const existing = await client.unit.findFirst({
    where: { id: input.unitId, organizationId: input.organizationId },
    select: { id: true, status: true, version: true },
  });
  if (!existing) throw DomainErrors.notFound("Jedinica");
  if (existing.status === input.newStatus) {
    return existing;
  }
  if (!input.allowOverride) {
    const allowed = ALLOWED_STATUS_TRANSITIONS[existing.status] ?? [];
    if (!allowed.includes(input.newStatus)) {
      throw DomainErrors.invalidState(
        `Prelaz iz statusa "${existing.status}" u "${input.newStatus}" nije dozvoljen.`,
      );
    }
  }

  const updated = await client.unit.update({
    where: { id: input.unitId },
    data: {
      status: input.newStatus,
      version: { increment: 1 },
    },
  });

  await client.unitStatusHistory.create({
    data: {
      organizationId: input.organizationId,
      unitId: input.unitId,
      previousStatus: existing.status,
      newStatus: input.newStatus,
      reason: input.reason ?? null,
      changedByUserId: input.actorUserId,
    },
  });

  // Only emit audit outside of any provided TX to keep it separate from the
  // caller's transactional boundary. If we're inside a tx, the caller is
  // responsible for whatever event they emit.
  if (!input.tx) {
    await recordAudit({
      action: "unit.status_changed",
      entityType: "Unit",
      entityId: input.unitId,
      organizationId: input.organizationId,
      actorUserId: input.actorUserId,
      previousValues: { status: existing.status },
      newValues: { status: input.newStatus, reason: input.reason },
    });
  }

  return updated;
}

export async function archiveUnit(input: {
  organizationId: string;
  actorUserId: string;
  unitId: string;
}) {
  const existing = await prisma.unit.findFirst({
    where: { id: input.unitId, organizationId: input.organizationId },
    select: { id: true, archivedAt: true, status: true },
  });
  if (!existing) throw DomainErrors.notFound("Jedinica");
  if (existing.archivedAt) {
    throw DomainErrors.invalidState("Jedinica je već arhivirana.");
  }
  if (
    existing.status === "RESERVED" ||
    existing.status === "CONTRACTED" ||
    existing.status === "SOLD"
  ) {
    throw DomainErrors.invalidState("Ne možete arhivirati jedinicu u aktivnom prodajnom procesu.");
  }
  await prisma.unit.update({
    where: { id: input.unitId },
    data: { archivedAt: new Date() },
  });
  await recordAudit({
    action: "unit.archived",
    entityType: "Unit",
    entityId: input.unitId,
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
  });
}

export async function restoreUnit(input: {
  organizationId: string;
  actorUserId: string;
  unitId: string;
}) {
  const existing = await prisma.unit.findFirst({
    where: { id: input.unitId, organizationId: input.organizationId },
    select: { id: true, archivedAt: true },
  });
  if (!existing) throw DomainErrors.notFound("Jedinica");
  if (!existing.archivedAt) {
    throw DomainErrors.invalidState("Jedinica nije arhivirana.");
  }
  await prisma.unit.update({
    where: { id: input.unitId },
    data: { archivedAt: null },
  });
  await recordAudit({
    action: "unit.restored",
    entityType: "Unit",
    entityId: input.unitId,
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
  });
}

export const ALLOWED_UNIT_STATUS_TRANSITIONS = ALLOWED_STATUS_TRANSITIONS;
