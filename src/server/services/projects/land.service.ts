import "server-only";

import type { LandDealType, ParcelMortgageStatus, Prisma } from "@prisma/client";

import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";
import { recordAudit } from "@/server/audit/audit";
import { toDecimal } from "@/lib/formatters/money";

/**
 * Zemljište: parcele, dogovori sa prodavcima zemljišta i zamena za
 * stanove. Uplate po dogovoru idu preko knjige troškova
 * (`ProjectExpense` sa `partyId = sellerPartyId` i `category = LAND`);
 * ovde samo sumiramo za prikaz stanja (ugovoreno vs. plaćeno vs.
 * predato preko zamene).
 */

export const PARCEL_MORTGAGE_STATUSES: ParcelMortgageStatus[] = ["NONE", "ACTIVE", "RELEASED"];
export const LAND_DEAL_TYPES: LandDealType[] = ["CASH", "SWAP", "MIXED"];

function trimOrNull(value: string | null | undefined, max: number): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

function parseDate(value: string | null | undefined, field: string): Date | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw DomainErrors.validation(`Neispravan ${field}.`);
  }
  return date;
}

function parseAmount(value: number | string | null | undefined, field = "iznos"): string | null {
  if (value == null || value === "") return null;
  const decimal = toDecimal(value);
  if (decimal.isNaN() || decimal.lessThan(0)) {
    throw DomainErrors.validation(`${field} mora biti ≥ 0.`);
  }
  return decimal.toFixed(2);
}

function parseAmountRequired(value: number | string, field = "iznos"): string {
  const parsed = parseAmount(value, field);
  if (parsed == null) throw DomainErrors.validation(`${field} je obavezan.`);
  return parsed;
}

function normalizeCurrency(value: string | null | undefined, fallback = "EUR"): string {
  const trimmed = (value ?? "").trim().toUpperCase();
  if (!trimmed) return fallback;
  if (!/^[A-Z]{3}$/.test(trimmed)) {
    throw DomainErrors.validation(`Neispravna valuta: ${value ?? ""}`);
  }
  return trimmed;
}

function parseMortgageStatus(value: string | null | undefined): ParcelMortgageStatus {
  if (!value) return "NONE";
  if ((PARCEL_MORTGAGE_STATUSES as string[]).includes(value)) {
    return value as ParcelMortgageStatus;
  }
  throw DomainErrors.badRequest(`Nepoznat status hipoteke: ${value}`);
}

function parseDealType(value: string | null | undefined): LandDealType {
  if (!value) return "CASH";
  if ((LAND_DEAL_TYPES as string[]).includes(value)) {
    return value as LandDealType;
  }
  throw DomainErrors.badRequest(`Nepoznat tip dogovora: ${value}`);
}

async function assertProjectOwned(organizationId: string, projectId: string): Promise<void> {
  const project = await prisma.project.findFirst({
    where: { id: projectId, organizationId },
    select: { id: true },
  });
  if (!project) throw DomainErrors.notFound("Projekat");
}

async function assertUnitInProject(
  organizationId: string,
  projectId: string,
  unitId: string,
): Promise<void> {
  const unit = await prisma.unit.findFirst({
    where: { id: unitId, organizationId, projectId },
    select: { id: true },
  });
  if (!unit) throw DomainErrors.badRequest("Stan ne pripada ovom projektu.");
}

async function assertParcelInProject(
  organizationId: string,
  projectId: string,
  parcelId: string,
): Promise<void> {
  const parcel = await prisma.projectParcel.findFirst({
    where: { id: parcelId, organizationId, projectId },
    select: { id: true },
  });
  if (!parcel) throw DomainErrors.badRequest("Parcela ne pripada ovom projektu.");
}

async function assertPartyExists(organizationId: string, partyId: string): Promise<void> {
  const party = await prisma.projectParty.findFirst({
    where: { id: partyId, organizationId },
    select: { id: true },
  });
  if (!party) throw DomainErrors.notFound("Druga strana");
}

export interface ParcelDto {
  id: string;
  cadastreNumber: string;
  cadastralMunicipality: string | null;
  area: string | null;
  address: string | null;
  mortgageStatus: ParcelMortgageStatus;
  mortgageHolder: string | null;
  mortgageAmount: string | null;
  mortgageCurrency: string;
  notes: string | null;
  archivedAt: Date | null;
  createdAt: Date;
}

function toParcelDto(row: {
  id: string;
  cadastreNumber: string;
  cadastralMunicipality: string | null;
  area: Prisma.Decimal | null;
  address: string | null;
  mortgageStatus: ParcelMortgageStatus;
  mortgageHolder: string | null;
  mortgageAmount: Prisma.Decimal | null;
  mortgageCurrency: string;
  notes: string | null;
  archivedAt: Date | null;
  createdAt: Date;
}): ParcelDto {
  return {
    id: row.id,
    cadastreNumber: row.cadastreNumber,
    cadastralMunicipality: row.cadastralMunicipality,
    area: row.area ? toDecimal(row.area).toFixed(2) : null,
    address: row.address,
    mortgageStatus: row.mortgageStatus,
    mortgageHolder: row.mortgageHolder,
    mortgageAmount: row.mortgageAmount ? toDecimal(row.mortgageAmount).toFixed(2) : null,
    mortgageCurrency: row.mortgageCurrency,
    notes: row.notes,
    archivedAt: row.archivedAt,
    createdAt: row.createdAt,
  };
}

export interface LandDealSwapDto {
  id: string;
  unitId: string;
  unitCode: string;
  agreedValue: string;
  currency: string;
  handedOverAt: string | null;
  notes: string | null;
}

export interface LandDealDto {
  id: string;
  projectId: string;
  parcelId: string | null;
  parcelLabel: string | null;
  sellerPartyId: string;
  sellerPartyName: string;
  dealType: LandDealType;
  cashAmount: string | null;
  cashCurrency: string;
  signedAt: string | null;
  notes: string | null;
  swaps: LandDealSwapDto[];
  swapTotal: string; // suma dogovorenih vrednosti stanova
  handedOverCount: number;
  cashPaid: string;
  cashRemaining: string;
  // "Plaćeno" = (cashPaid + sum(handedOver swap values))
  fullyPaidCashPart: boolean;
  fullyHandedOverSwapPart: boolean;
}

function toIsoDate(value: Date | null): string | null {
  if (!value) return null;
  return value.toISOString().slice(0, 10);
}

export async function listProjectParcels(input: {
  organizationId: string;
  projectId: string;
  includeArchived?: boolean;
}): Promise<ParcelDto[]> {
  await assertProjectOwned(input.organizationId, input.projectId);
  const rows = await prisma.projectParcel.findMany({
    where: {
      organizationId: input.organizationId,
      projectId: input.projectId,
      ...(input.includeArchived ? {} : { archivedAt: null }),
    },
    orderBy: [{ cadastreNumber: "asc" }],
  });
  return rows.map(toParcelDto);
}

export async function createProjectParcel(input: {
  organizationId: string;
  actorUserId: string;
  projectId: string;
  cadastreNumber: string;
  cadastralMunicipality?: string | null;
  area?: number | string | null;
  address?: string | null;
  mortgageStatus?: string | null;
  mortgageHolder?: string | null;
  mortgageAmount?: number | string | null;
  mortgageCurrency?: string | null;
  notes?: string | null;
}): Promise<ParcelDto> {
  await assertProjectOwned(input.organizationId, input.projectId);
  const cadastreNumber = (input.cadastreNumber ?? "").trim();
  if (!cadastreNumber) {
    throw DomainErrors.validation("Broj parcele je obavezan.");
  }
  const created = await prisma.projectParcel.create({
    data: {
      organizationId: input.organizationId,
      projectId: input.projectId,
      cadastreNumber: cadastreNumber.slice(0, 120),
      cadastralMunicipality: trimOrNull(input.cadastralMunicipality, 200),
      area: parseAmount(input.area, "površina parcele"),
      address: trimOrNull(input.address, 500),
      mortgageStatus: parseMortgageStatus(input.mortgageStatus),
      mortgageHolder: trimOrNull(input.mortgageHolder, 200),
      mortgageAmount: parseAmount(input.mortgageAmount, "iznos hipoteke"),
      mortgageCurrency: normalizeCurrency(input.mortgageCurrency),
      notes: trimOrNull(input.notes, 2000),
    } satisfies Prisma.ProjectParcelUncheckedCreateInput,
  });
  await recordAudit({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    entityType: "ProjectParcel",
    entityId: created.id,
    action: "project.parcel_created",
    metadata: { cadastreNumber: created.cadastreNumber },
  });
  return toParcelDto(created);
}

export async function updateProjectParcel(input: {
  organizationId: string;
  actorUserId: string;
  parcelId: string;
  patch: {
    cadastreNumber?: string;
    cadastralMunicipality?: string | null;
    area?: number | string | null;
    address?: string | null;
    mortgageStatus?: string | null;
    mortgageHolder?: string | null;
    mortgageAmount?: number | string | null;
    mortgageCurrency?: string | null;
    notes?: string | null;
    archived?: boolean;
  };
}): Promise<ParcelDto> {
  const existing = await prisma.projectParcel.findFirst({
    where: { id: input.parcelId, organizationId: input.organizationId },
  });
  if (!existing) throw DomainErrors.notFound("Parcela");
  const data: Prisma.ProjectParcelUpdateInput = {};
  if (input.patch.cadastreNumber !== undefined) {
    const next = input.patch.cadastreNumber.trim();
    if (!next) throw DomainErrors.validation("Broj parcele je obavezan.");
    data.cadastreNumber = next.slice(0, 120);
  }
  if (input.patch.cadastralMunicipality !== undefined) {
    data.cadastralMunicipality = trimOrNull(input.patch.cadastralMunicipality, 200);
  }
  if (input.patch.area !== undefined) {
    data.area = parseAmount(input.patch.area, "površina parcele");
  }
  if (input.patch.address !== undefined) data.address = trimOrNull(input.patch.address, 500);
  if (input.patch.mortgageStatus !== undefined) {
    data.mortgageStatus = parseMortgageStatus(input.patch.mortgageStatus);
  }
  if (input.patch.mortgageHolder !== undefined) {
    data.mortgageHolder = trimOrNull(input.patch.mortgageHolder, 200);
  }
  if (input.patch.mortgageAmount !== undefined) {
    data.mortgageAmount = parseAmount(input.patch.mortgageAmount, "iznos hipoteke");
  }
  if (input.patch.mortgageCurrency !== undefined) {
    data.mortgageCurrency = normalizeCurrency(
      input.patch.mortgageCurrency,
      existing.mortgageCurrency,
    );
  }
  if (input.patch.notes !== undefined) data.notes = trimOrNull(input.patch.notes, 2000);
  if (input.patch.archived !== undefined) {
    data.archivedAt = input.patch.archived ? new Date() : null;
  }
  const updated = await prisma.projectParcel.update({ where: { id: existing.id }, data });
  await recordAudit({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    entityType: "ProjectParcel",
    entityId: updated.id,
    action: "project.parcel_updated",
    metadata: { changedKeys: Object.keys(input.patch) },
  });
  return toParcelDto(updated);
}

export async function deleteProjectParcel(input: {
  organizationId: string;
  actorUserId: string;
  parcelId: string;
}): Promise<void> {
  const existing = await prisma.projectParcel.findFirst({
    where: { id: input.parcelId, organizationId: input.organizationId },
    include: { _count: { select: { deals: true } } },
  });
  if (!existing) throw DomainErrors.notFound("Parcela");
  if (existing._count.deals > 0) {
    throw DomainErrors.badRequest(
      "Parcela je vezana za dogovor sa prodavcem. Arhivirajte je umesto brisanja.",
    );
  }
  await prisma.projectParcel.delete({ where: { id: existing.id } });
  await recordAudit({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    entityType: "ProjectParcel",
    entityId: existing.id,
    action: "project.parcel_deleted",
    metadata: { cadastreNumber: existing.cadastreNumber },
  });
}

const dealInclude = {
  parcel: { select: { id: true, cadastreNumber: true } },
  sellerParty: { select: { id: true, name: true } },
  swaps: {
    include: { unit: { select: { id: true, code: true } } },
    orderBy: { createdAt: "asc" },
  },
} satisfies Prisma.LandSellerDealInclude;

type DealRow = Prisma.LandSellerDealGetPayload<{ include: typeof dealInclude }>;

async function sumCashPaidForDeal(deal: DealRow): Promise<string> {
  // Zbir uplata iz knjige troškova za istu drugu stranu + kategorija LAND
  // u istom projektu i u istoj valuti kao dogovor.
  const expenses = await prisma.projectExpense.findMany({
    where: {
      organizationId: deal.organizationId,
      projectId: deal.projectId,
      partyId: deal.sellerPartyId,
      category: "LAND",
      archivedAt: null,
      currency: deal.cashCurrency,
    },
    include: { payments: { select: { amount: true, currency: true } } },
  });
  let paid = toDecimal(0);
  for (const expense of expenses) {
    for (const payment of expense.payments) {
      if (payment.currency === deal.cashCurrency) {
        paid = paid.add(toDecimal(payment.amount));
      }
    }
  }
  return paid.toFixed(2);
}

async function toDealDto(deal: DealRow): Promise<LandDealDto> {
  const cashPaid = await sumCashPaidForDeal(deal);
  const cashAmount = deal.cashAmount ? toDecimal(deal.cashAmount).toFixed(2) : null;
  const cashRemaining = cashAmount
    ? toDecimal(cashAmount).sub(toDecimal(cashPaid)).toFixed(2)
    : "0";
  const fullyPaidCashPart =
    deal.dealType === "SWAP"
      ? true
      : cashAmount == null || toDecimal(cashRemaining).lessThanOrEqualTo(0);
  const swaps = deal.swaps.map((swap) => ({
    id: swap.id,
    unitId: swap.unitId,
    unitCode: swap.unit.code,
    agreedValue: toDecimal(swap.agreedValue).toFixed(2),
    currency: swap.currency,
    handedOverAt: toIsoDate(swap.handedOverAt),
    notes: swap.notes,
  }));
  const swapTotal = swaps
    .reduce((acc, s) => acc.add(toDecimal(s.agreedValue)), toDecimal(0))
    .toFixed(2);
  const handedOverCount = swaps.filter((s) => s.handedOverAt != null).length;
  const fullyHandedOverSwapPart =
    deal.dealType === "CASH" ? true : swaps.length > 0 && handedOverCount === swaps.length;
  return {
    id: deal.id,
    projectId: deal.projectId,
    parcelId: deal.parcelId,
    parcelLabel: deal.parcel?.cadastreNumber ?? null,
    sellerPartyId: deal.sellerPartyId,
    sellerPartyName: deal.sellerParty.name,
    dealType: deal.dealType,
    cashAmount,
    cashCurrency: deal.cashCurrency,
    signedAt: toIsoDate(deal.signedAt),
    notes: deal.notes,
    swaps,
    swapTotal,
    handedOverCount,
    cashPaid,
    cashRemaining,
    fullyPaidCashPart,
    fullyHandedOverSwapPart,
  };
}

export async function listLandDeals(input: {
  organizationId: string;
  projectId: string;
}): Promise<LandDealDto[]> {
  await assertProjectOwned(input.organizationId, input.projectId);
  const rows = await prisma.landSellerDeal.findMany({
    where: {
      organizationId: input.organizationId,
      projectId: input.projectId,
      archivedAt: null,
    },
    include: dealInclude,
    orderBy: [{ signedAt: "desc" }, { createdAt: "desc" }],
  });
  return Promise.all(rows.map((row) => toDealDto(row)));
}

export async function createLandDeal(input: {
  organizationId: string;
  actorUserId: string;
  projectId: string;
  sellerPartyId: string;
  parcelId?: string | null;
  dealType?: string | null;
  cashAmount?: number | string | null;
  cashCurrency?: string | null;
  signedAt?: string | null;
  notes?: string | null;
}): Promise<LandDealDto> {
  await assertProjectOwned(input.organizationId, input.projectId);
  await assertPartyExists(input.organizationId, input.sellerPartyId);
  if (input.parcelId) {
    await assertParcelInProject(input.organizationId, input.projectId, input.parcelId);
  }
  const dealType = parseDealType(input.dealType);
  const cashAmount =
    dealType === "SWAP"
      ? null
      : input.cashAmount != null
        ? parseAmountRequired(input.cashAmount, "iznos ugovora")
        : null;
  const created = await prisma.landSellerDeal.create({
    data: {
      organizationId: input.organizationId,
      projectId: input.projectId,
      parcelId: input.parcelId ?? null,
      sellerPartyId: input.sellerPartyId,
      dealType,
      cashAmount,
      cashCurrency: normalizeCurrency(input.cashCurrency),
      signedAt: parseDate(input.signedAt, "datum potpisa"),
      notes: trimOrNull(input.notes, 2000),
    } satisfies Prisma.LandSellerDealUncheckedCreateInput,
    include: dealInclude,
  });
  await recordAudit({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    entityType: "LandSellerDeal",
    entityId: created.id,
    action: "project.land_deal_created",
    metadata: { projectId: created.projectId, dealType: created.dealType },
  });
  return toDealDto(created);
}

export async function updateLandDeal(input: {
  organizationId: string;
  actorUserId: string;
  dealId: string;
  patch: {
    parcelId?: string | null;
    dealType?: string | null;
    cashAmount?: number | string | null;
    cashCurrency?: string | null;
    signedAt?: string | null;
    notes?: string | null;
    archived?: boolean;
  };
}): Promise<LandDealDto> {
  const existing = await prisma.landSellerDeal.findFirst({
    where: { id: input.dealId, organizationId: input.organizationId },
  });
  if (!existing) throw DomainErrors.notFound("Dogovor sa prodavcem");
  const data: Prisma.LandSellerDealUpdateInput = {};
  if (input.patch.parcelId !== undefined) {
    if (input.patch.parcelId) {
      await assertParcelInProject(input.organizationId, existing.projectId, input.patch.parcelId);
      data.parcel = { connect: { id: input.patch.parcelId } };
    } else {
      data.parcel = { disconnect: true };
    }
  }
  if (input.patch.dealType !== undefined) data.dealType = parseDealType(input.patch.dealType);
  if (input.patch.cashAmount !== undefined) {
    data.cashAmount = parseAmount(input.patch.cashAmount, "iznos ugovora");
  }
  if (input.patch.cashCurrency !== undefined) {
    data.cashCurrency = normalizeCurrency(input.patch.cashCurrency, existing.cashCurrency);
  }
  if (input.patch.signedAt !== undefined) {
    data.signedAt = parseDate(input.patch.signedAt, "datum potpisa");
  }
  if (input.patch.notes !== undefined) data.notes = trimOrNull(input.patch.notes, 2000);
  if (input.patch.archived !== undefined) {
    data.archivedAt = input.patch.archived ? new Date() : null;
  }
  const updated = await prisma.landSellerDeal.update({
    where: { id: existing.id },
    data,
    include: dealInclude,
  });
  await recordAudit({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    entityType: "LandSellerDeal",
    entityId: updated.id,
    action: "project.land_deal_updated",
    metadata: { changedKeys: Object.keys(input.patch) },
  });
  return toDealDto(updated);
}

export async function deleteLandDeal(input: {
  organizationId: string;
  actorUserId: string;
  dealId: string;
}): Promise<void> {
  const existing = await prisma.landSellerDeal.findFirst({
    where: { id: input.dealId, organizationId: input.organizationId },
    select: { id: true, projectId: true },
  });
  if (!existing) throw DomainErrors.notFound("Dogovor sa prodavcem");
  await prisma.landSellerDeal.delete({ where: { id: existing.id } });
  await recordAudit({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    entityType: "LandSellerDeal",
    entityId: existing.id,
    action: "project.land_deal_deleted",
    metadata: { projectId: existing.projectId },
  });
}

export async function addLandDealSwap(input: {
  organizationId: string;
  actorUserId: string;
  dealId: string;
  unitId: string;
  agreedValue: number | string;
  currency?: string | null;
  handedOverAt?: string | null;
  notes?: string | null;
}): Promise<LandDealDto> {
  const deal = await prisma.landSellerDeal.findFirst({
    where: { id: input.dealId, organizationId: input.organizationId },
    select: { id: true, projectId: true, cashCurrency: true },
  });
  if (!deal) throw DomainErrors.notFound("Dogovor sa prodavcem");
  await assertUnitInProject(input.organizationId, deal.projectId, input.unitId);
  const existing = await prisma.landDealUnitSwap.findFirst({
    where: { dealId: deal.id, unitId: input.unitId },
    select: { id: true },
  });
  if (existing) {
    throw DomainErrors.validation("Ovaj stan je već u zameni za ovaj dogovor.");
  }
  await prisma.landDealUnitSwap.create({
    data: {
      organizationId: input.organizationId,
      dealId: deal.id,
      unitId: input.unitId,
      agreedValue: parseAmountRequired(input.agreedValue, "dogovorena vrednost stana"),
      currency: normalizeCurrency(input.currency, deal.cashCurrency),
      handedOverAt: parseDate(input.handedOverAt, "datum predaje"),
      notes: trimOrNull(input.notes, 2000),
    } satisfies Prisma.LandDealUnitSwapUncheckedCreateInput,
  });
  await recordAudit({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    entityType: "LandSellerDeal",
    entityId: deal.id,
    action: "project.land_deal_swap_added",
    metadata: { unitId: input.unitId },
  });
  const reloaded = await prisma.landSellerDeal.findUniqueOrThrow({
    where: { id: deal.id },
    include: dealInclude,
  });
  return toDealDto(reloaded);
}

export async function updateLandDealSwap(input: {
  organizationId: string;
  actorUserId: string;
  swapId: string;
  patch: {
    agreedValue?: number | string;
    currency?: string | null;
    handedOverAt?: string | null;
    notes?: string | null;
  };
}): Promise<void> {
  const existing = await prisma.landDealUnitSwap.findFirst({
    where: { id: input.swapId, organizationId: input.organizationId },
    select: { id: true, dealId: true, currency: true },
  });
  if (!existing) throw DomainErrors.notFound("Stan u zameni");
  const data: Prisma.LandDealUnitSwapUpdateInput = {};
  if (input.patch.agreedValue !== undefined) {
    data.agreedValue = parseAmountRequired(input.patch.agreedValue, "dogovorena vrednost stana");
  }
  if (input.patch.currency !== undefined) {
    data.currency = normalizeCurrency(input.patch.currency, existing.currency);
  }
  if (input.patch.handedOverAt !== undefined) {
    data.handedOverAt = parseDate(input.patch.handedOverAt, "datum predaje");
  }
  if (input.patch.notes !== undefined) data.notes = trimOrNull(input.patch.notes, 2000);
  await prisma.landDealUnitSwap.update({ where: { id: existing.id }, data });
  await recordAudit({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    entityType: "LandSellerDeal",
    entityId: existing.dealId,
    action: "project.land_deal_swap_updated",
    metadata: { swapId: existing.id, changedKeys: Object.keys(input.patch) },
  });
}

export async function removeLandDealSwap(input: {
  organizationId: string;
  actorUserId: string;
  swapId: string;
}): Promise<void> {
  const existing = await prisma.landDealUnitSwap.findFirst({
    where: { id: input.swapId, organizationId: input.organizationId },
    select: { id: true, dealId: true, unitId: true },
  });
  if (!existing) throw DomainErrors.notFound("Stan u zameni");
  await prisma.landDealUnitSwap.delete({ where: { id: existing.id } });
  await recordAudit({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    entityType: "LandSellerDeal",
    entityId: existing.dealId,
    action: "project.land_deal_swap_removed",
    metadata: { unitId: existing.unitId },
  });
}

/**
 * Za badge na listi jedinica / strani jedinice: vrati stan oznake
 * "ustupljen prodavcu zemljišta" za zadati skup stanova.
 */
export async function loadUnitLandDealFlags(input: {
  organizationId: string;
  unitIds: string[];
}): Promise<Map<string, { sellerName: string; handedOver: boolean; dealId: string }>> {
  if (input.unitIds.length === 0) return new Map();
  const rows = await prisma.landDealUnitSwap.findMany({
    where: {
      organizationId: input.organizationId,
      unitId: { in: input.unitIds },
    },
    include: {
      deal: { include: { sellerParty: { select: { name: true } } } },
    },
  });
  const result = new Map<string, { sellerName: string; handedOver: boolean; dealId: string }>();
  for (const row of rows) {
    // ako je stan u više dogovora, prikazujemo prvi aktivni
    if (!result.has(row.unitId)) {
      result.set(row.unitId, {
        sellerName: row.deal.sellerParty.name,
        handedOver: row.handedOverAt != null,
        dealId: row.deal.id,
      });
    }
  }
  return result;
}
