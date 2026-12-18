import "server-only";

import type { Prisma, ProjectPartyKind } from "@prisma/client";

import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";
import { recordAudit } from "@/server/audit/audit";
import { PROJECT_PARTY_KINDS, type ProjectPartyDto } from "@/lib/projects/ledger";
import { projectPartyPiiPatch } from "@/server/security/pii-dual-write";
import { readProjectPartyPii } from "@/server/security/read-encrypted";

export { PROJECT_PARTY_KINDS, type ProjectPartyDto } from "@/lib/projects/ledger";

/**
 * "Druge strane" u knjizi troškova projekta — prodavci zemljišta,
 * izvođači, konsultanti, dobavljači, nadležni organi. Čuvaju se po
 * organizaciji (ne po projektu) kako bi isti izvođač mogao da se
 * ponovo koristi.
 */

function toDto(row: {
  id: string;
  name: string;
  kind: ProjectPartyKind;
  taxId: string | null;
  taxIdEnc?: string | null;
  address: string | null;
  email: string | null;
  phone: string | null;
  iban: string | null;
  ibanEnc?: string | null;
  notes: string | null;
  archivedAt: Date | null;
  createdAt: Date;
}): ProjectPartyDto {
  // Nivo 1 flip-reads: ako postoji ciphertext kolona, dekriptujemo je
  // i vracamo kao primarnu vrednost. Plaintext sluzi samo kao fallback
  // za legacy zapise i nestaje potpuno u PR D (drop plaintext).
  const pii = readProjectPartyPii(row);
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    taxId: pii.taxId,
    address: row.address,
    email: row.email,
    phone: row.phone,
    iban: pii.iban,
    notes: row.notes,
    archivedAt: row.archivedAt,
    createdAt: row.createdAt,
  };
}

function trimOrNull(value: string | null | undefined, max = 500): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

function parseKind(value: string | null | undefined): ProjectPartyKind {
  if (!value) return "OTHER";
  if ((PROJECT_PARTY_KINDS as readonly string[]).includes(value)) {
    return value as ProjectPartyKind;
  }
  throw DomainErrors.badRequest(`Nepoznat tip druge strane: ${value}`);
}

export async function listProjectParties(input: {
  organizationId: string;
  includeArchived?: boolean;
  kind?: ProjectPartyKind | null;
}): Promise<ProjectPartyDto[]> {
  const where: Prisma.ProjectPartyWhereInput = {
    organizationId: input.organizationId,
    ...(input.includeArchived ? {} : { archivedAt: null }),
    ...(input.kind ? { kind: input.kind } : {}),
  };
  const rows = await prisma.projectParty.findMany({
    where,
    orderBy: [{ name: "asc" }],
  });
  return rows.map(toDto);
}

export async function createProjectParty(input: {
  organizationId: string;
  actorUserId: string;
  name: string;
  kind?: string | null;
  taxId?: string | null;
  address?: string | null;
  email?: string | null;
  phone?: string | null;
  iban?: string | null;
  notes?: string | null;
}): Promise<ProjectPartyDto> {
  const name = (input.name ?? "").trim();
  if (!name) throw DomainErrors.validation("Naziv druge strane je obavezan.");
  if (name.length > 200) {
    throw DomainErrors.validation("Naziv druge strane je predugačak (max 200 znakova).");
  }
  const taxIdClean = trimOrNull(input.taxId, 60);
  const ibanClean = trimOrNull(input.iban, 60);
  const created = await prisma.projectParty.create({
    data: {
      organizationId: input.organizationId,
      name,
      kind: parseKind(input.kind),
      // Dual-write: plaintext + `*Enc` + `*Hash` za pretragu.
      ...projectPartyPiiPatch({ taxId: taxIdClean, iban: ibanClean }),
      address: trimOrNull(input.address, 500),
      email: trimOrNull(input.email, 200),
      phone: trimOrNull(input.phone, 60),
      notes: trimOrNull(input.notes, 2000),
    } satisfies Prisma.ProjectPartyUncheckedCreateInput,
  });
  await recordAudit({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    entityType: "ProjectParty",
    entityId: created.id,
    action: "project.party_created",
    metadata: { name: created.name, kind: created.kind },
  });
  return toDto(created);
}

export async function updateProjectParty(input: {
  organizationId: string;
  actorUserId: string;
  partyId: string;
  patch: {
    name?: string;
    kind?: string | null;
    taxId?: string | null;
    address?: string | null;
    email?: string | null;
    phone?: string | null;
    iban?: string | null;
    notes?: string | null;
    archived?: boolean;
  };
}): Promise<ProjectPartyDto> {
  const existing = await prisma.projectParty.findFirst({
    where: { id: input.partyId, organizationId: input.organizationId },
  });
  if (!existing) throw DomainErrors.notFound("Druga strana");

  const data: Prisma.ProjectPartyUpdateInput = {};
  if (input.patch.name !== undefined) {
    const name = input.patch.name.trim();
    if (!name) throw DomainErrors.validation("Naziv druge strane je obavezan.");
    if (name.length > 200) {
      throw DomainErrors.validation("Naziv druge strane je predugačak (max 200 znakova).");
    }
    data.name = name;
  }
  if (input.patch.kind !== undefined) data.kind = parseKind(input.patch.kind);
  if (input.patch.address !== undefined) data.address = trimOrNull(input.patch.address, 500);
  if (input.patch.email !== undefined) data.email = trimOrNull(input.patch.email, 200);
  if (input.patch.phone !== undefined) data.phone = trimOrNull(input.patch.phone, 60);
  if (input.patch.notes !== undefined) data.notes = trimOrNull(input.patch.notes, 2000);
  // Dual-write osetljivih polja (PIB, IBAN).
  const piiPatch = projectPartyPiiPatch({
    taxId: input.patch.taxId === undefined ? undefined : trimOrNull(input.patch.taxId, 60),
    iban: input.patch.iban === undefined ? undefined : trimOrNull(input.patch.iban, 60),
  });
  Object.assign(data, piiPatch);
  if (input.patch.archived !== undefined) {
    data.archivedAt = input.patch.archived ? new Date() : null;
  }

  const updated = await prisma.projectParty.update({
    where: { id: existing.id },
    data,
  });
  await recordAudit({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    entityType: "ProjectParty",
    entityId: updated.id,
    action: "project.party_updated",
    metadata: { changedKeys: Object.keys(input.patch) },
  });
  return toDto(updated);
}

export async function deleteProjectParty(input: {
  organizationId: string;
  actorUserId: string;
  partyId: string;
}): Promise<void> {
  const existing = await prisma.projectParty.findFirst({
    where: { id: input.partyId, organizationId: input.organizationId },
    include: { _count: { select: { expenses: true } } },
  });
  if (!existing) throw DomainErrors.notFound("Druga strana");
  if (existing._count.expenses > 0) {
    // Ne brišemo ako već postoji trag; arhivirajte stranu umesto brisanja.
    throw DomainErrors.badRequest(
      "Druga strana je vezana za postojeće stavke troška. Arhivirajte je umesto brisanja.",
    );
  }
  await prisma.projectParty.delete({ where: { id: existing.id } });
  await recordAudit({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    entityType: "ProjectParty",
    entityId: existing.id,
    action: "project.party_deleted",
    metadata: { name: existing.name },
  });
}
