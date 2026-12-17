import "server-only";
import type { Prisma } from "@prisma/client";

import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";
import { recordAudit } from "@/server/audit/audit";
import {
  FALLBACK_PHASE_KEY,
  PROJECT_PHASE_TEMPLATE,
  PROJECT_STEP_TEMPLATE,
  computeProjectProgress,
  computeStepStatus,
  flattenTemplate,
  isPhaseEditable,
  isTemplateStepKey,
  phaseKeyForStepTemplateKey,
  type ProjectPhaseKey,
  type ProjectPhaseState,
  type ProjectStepStatus,
} from "@/lib/projects/process-template";

/**
 * Tok projekta — servis sloj (Faza 1).
 *
 * Vlasnik čita korake preko `project.read`; sve mutacije traže
 * `project.process`. Ovaj modul čuva poslovno pravilo:
 *
 *   - Status koraka sa podkoracima je izračunat, nikad direktno
 *     postavljen. Pokušaj da se postavi vraća VALIDATION grešku.
 *   - Šifre iz šablona su jedinstvene po projektu (DB constraint),
 *     pa `startProcess` ne može dva puta napraviti iste korake.
 *     Drugi poziv ne diraju postojeće korake, samo doda ono što fali
 *     (kada se šablon proširi u sledećoj verziji).
 *   - Brisanje standardnog koraka je dozvoljeno; sopstveni koraci se
 *     mogu dodati naknadno. „Ne primenjuje se“ je preferirani način
 *     da se korak preskoči, jer ostaje vidljiv u istoriji.
 */

export const PROJECT_STEP_STATUSES = [
  "NOT_STARTED",
  "IN_PROGRESS",
  "COMPLETED",
  "NOT_APPLICABLE",
] as const;

export type ProjectStepId = string;

export interface ProjectStepSummary {
  id: ProjectStepId;
  templateKey: string | null;
  /** Oznaka faze top-level koraka. Podkorak ima istu fazu kao roditelj. */
  phaseKey: ProjectPhaseKey;
  name: string;
  description: string | null;
  sortOrder: number;
  status: ProjectStepStatus;
  /** Status u koji se korak razrešava uzevši u obzir podkorake. */
  effectiveStatus: ProjectStepStatus;
  dueDate: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
  assignedUserId: string | null;
  assignedUserName: string | null;
  buildingId: string | null;
  buildingName: string | null;
  decisionNumber: string | null;
  decisionIssuer: string | null;
  decisionDate: Date | null;
  decisionValidUntil: Date | null;
  notes: string | null;
  updatedAt: Date;
  version: number;
  items: ProjectStepItemSummary[];
  itemsDone: number;
  children: ProjectStepSummary[];
  /** `true` ako je ovo roditelj sa bar jednim podkorakom. */
  hasChildren: boolean;
}

export interface ProjectStepItemSummary {
  id: string;
  label: string;
  templateKey: string | null;
  sortOrder: number;
  notRequired: boolean;
  notes: string | null;
  documentCount: number;
}

export interface ProjectPhaseSummary {
  key: ProjectPhaseKey;
  order: number;
  state: ProjectPhaseState;
  locked: boolean;
  submittedAt: Date | null;
  submittedByUserId: string | null;
  submittedByUserName: string | null;
  decidedAt: Date | null;
  decidedByUserId: string | null;
  decidedByUserName: string | null;
  returnReason: string | null;
  totalSteps: number;
  completedSteps: number;
  activeSteps: number;
  version: number;
}

export interface ProjectProcessResult {
  started: boolean;
  steps: ProjectStepSummary[];
  phases: ProjectPhaseSummary[];
  currentPhaseKey: ProjectPhaseKey;
  progress: number;
  totalSteps: number;
  completedSteps: number;
}

type PrismaStepRow = Prisma.ProjectStepGetPayload<{
  include: {
    assignedUser: { select: { id: true; name: true; email: true } };
    building: { select: { id: true; name: true; code: true } };
    items: true;
  };
}>;

/**
 * Učitava stanja svih pet faza projekta kao mapu
 * `phaseKey → state`. Faze koje još nisu kreirane u bazi tretiraju se
 * kao `OPEN`, što znači da aplikacija vidi novi projekat kao
 * „otvoren od prve faze“.
 */
export async function loadProjectPhaseStates(
  organizationId: string,
  projectId: string,
): Promise<Map<ProjectPhaseKey, ProjectPhaseState>> {
  const rows = await prisma.projectPhase.findMany({
    where: { organizationId, projectId },
    select: { phaseKey: true, state: true },
  });
  const map = new Map<ProjectPhaseKey, ProjectPhaseState>();
  for (const row of rows) {
    map.set(row.phaseKey as ProjectPhaseKey, row.state as ProjectPhaseState);
  }
  return map;
}

/**
 * Faza datog koraka. Podkorak pozajmljuje fazu od roditelja; ručno
 * dodat korak bez `templateKey` pada u `FALLBACK_PHASE_KEY` osim ako
 * je njegov `phaseKey` ručno postavljen u bazi.
 */
async function loadStepPhaseKey(
  organizationId: string,
  stepId: string,
): Promise<ProjectPhaseKey> {
  const row = await prisma.projectStep.findFirst({
    where: { id: stepId, organizationId },
    select: {
      phaseKey: true,
      templateKey: true,
      parentId: true,
      parent: { select: { phaseKey: true, templateKey: true } },
    },
  });
  if (!row) throw DomainErrors.notFound("Korak");
  if (row.parentId && row.parent) {
    if (row.parent.phaseKey) return row.parent.phaseKey as ProjectPhaseKey;
    return phaseKeyForStepTemplateKey(row.parent.templateKey);
  }
  if (row.phaseKey) return row.phaseKey as ProjectPhaseKey;
  return phaseKeyForStepTemplateKey(row.templateKey);
}

/**
 * Baca `FORBIDDEN` ako je faza datog koraka zaključana (prethodna nije
 * potvrđena ili je ova trenutno `SUBMITTED`/`APPROVED`). Zove se iz
 * svake mutacije koraka, stavke i dokumenta.
 */
export async function assertStepPhaseEditable(input: {
  organizationId: string;
  projectId: string;
  stepId: string;
}): Promise<void> {
  const [phaseKey, states] = await Promise.all([
    loadStepPhaseKey(input.organizationId, input.stepId),
    loadProjectPhaseStates(input.organizationId, input.projectId),
  ]);
  if (!isPhaseEditable(phaseKey, states)) {
    throw DomainErrors.forbidden(
      "Korak je u zaključanoj fazi. Unos nije moguć dok se faza ne otključa.",
    );
  }
}

/** Lenjo kreira red `ProjectPhase` za svih 5 faza ako već ne postoje. */
export async function ensureProjectPhases(input: {
  organizationId: string;
  projectId: string;
}): Promise<void> {
  const existing = await prisma.projectPhase.findMany({
    where: { organizationId: input.organizationId, projectId: input.projectId },
    select: { phaseKey: true },
  });
  const have = new Set(existing.map((r) => r.phaseKey));
  const missing = PROJECT_PHASE_TEMPLATE.filter((p) => !have.has(p.key));
  if (missing.length === 0) return;
  await prisma.projectPhase.createMany({
    data: missing.map((p) => ({
      organizationId: input.organizationId,
      projectId: input.projectId,
      phaseKey: p.key,
      state: "OPEN" as const,
    })),
    skipDuplicates: true,
  });
}

async function assertProjectOwned(organizationId: string, projectId: string): Promise<void> {
  const project = await prisma.project.findFirst({
    where: { id: projectId, organizationId },
    select: { id: true },
  });
  if (!project) throw DomainErrors.notFound("Projekat");
}

function stepIncludeArgs() {
  return {
    assignedUser: { select: { id: true, name: true, email: true } },
    building: { select: { id: true, name: true, code: true } },
    items: { orderBy: { sortOrder: "asc" as const } },
  } satisfies Prisma.ProjectStepInclude;
}

function toItemSummary(
  row: PrismaStepRow["items"][number],
  documentCountByItemId: Map<string, number>,
): ProjectStepItemSummary {
  return {
    id: row.id,
    label: row.label,
    templateKey: row.templateKey,
    sortOrder: row.sortOrder,
    notRequired: row.notRequired,
    notes: row.notes,
    documentCount: documentCountByItemId.get(row.id) ?? 0,
  };
}

function toStepSummary(
  row: PrismaStepRow,
  childrenByParent: Map<string, PrismaStepRow[]>,
  documentCountByItemId: Map<string, number>,
  derivedStatusByKey: Map<string, ProjectStepStatus> = new Map(),
  parentPhaseKey: ProjectPhaseKey | null = null,
): ProjectStepSummary {
  const ownPhaseKey = parentPhaseKey
    ? parentPhaseKey
    : ((row.phaseKey as ProjectPhaseKey | null) ??
      phaseKeyForStepTemplateKey(row.templateKey));
  const kids = childrenByParent.get(row.id) ?? [];
  const children = kids
    .map((kid) =>
      toStepSummary(kid, childrenByParent, documentCountByItemId, derivedStatusByKey, ownPhaseKey),
    )
    .sort((a, b) => a.sortOrder - b.sortOrder);
  // Pravilo za `templateKey` koji ima auto-derivaciju (npr. credit-docs,
  // clauses): ako korisnik nije markirao NOT_APPLICABLE, koristi
  // auto-izračunat status iz prodaja. NA prevazilazi auto-derivaciju
  // (korisnik je svesno rekao "ne primenjuje se").
  const derivedStatus =
    row.templateKey && derivedStatusByKey.has(row.templateKey)
      ? derivedStatusByKey.get(row.templateKey)!
      : null;
  const ownStatus = row.status as ProjectStepStatus;
  const autoStatus =
    derivedStatus != null && ownStatus !== "NOT_APPLICABLE" ? derivedStatus : ownStatus;
  const effectiveStatus = children.length
    ? computeStepStatus(children.map((c) => c.effectiveStatus))
    : autoStatus;
  const items = row.items.map((i) => toItemSummary(i, documentCountByItemId));
  const itemsDone = items.filter((i) => i.notRequired || i.documentCount > 0).length;
  return {
    id: row.id,
    templateKey: row.templateKey,
    phaseKey: ownPhaseKey,
    name: row.name,
    description: row.description,
    sortOrder: row.sortOrder,
    status: row.status as ProjectStepStatus,
    effectiveStatus,
    dueDate: row.dueDate,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    assignedUserId: row.assignedUserId,
    assignedUserName: row.assignedUser?.name ?? row.assignedUser?.email ?? null,
    buildingId: row.buildingId,
    buildingName: row.building ? `${row.building.code} · ${row.building.name}` : null,
    decisionNumber: row.decisionNumber,
    decisionIssuer: row.decisionIssuer,
    decisionDate: row.decisionDate,
    decisionValidUntil: row.decisionValidUntil,
    notes: row.notes,
    updatedAt: row.updatedAt,
    version: row.version,
    items,
    itemsDone,
    children,
    hasChildren: children.length > 0,
  };
}

/**
 * Auto-derivacija statusa za korake koji se broje iz prodaja. Trenutno:
 * - `credit-docs` — završen kada je svim prodajama upisan
 *   `creditDocsSentAt`.
 * - `clauses`     — završen kada je svim prodajama upisan
 *   `clauseIssuedAt`.
 * Prodaje koje su izričito otkazane (`CANCELLED`) se izuzimaju, inače
 * se nijedan korak nikada ne bi "završio".
 */
async function loadSalesDerivedStatuses(
  organizationId: string,
  projectId: string,
): Promise<Map<string, ProjectStepStatus>> {
  const sales = await prisma.sale.findMany({
    where: {
      organizationId,
      projectId,
      status: { not: "CANCELED" },
    },
    select: { creditDocsSentAt: true, clauseIssuedAt: true },
  });
  const total = sales.length;
  const result = new Map<string, ProjectStepStatus>();
  if (total === 0) return result;
  function statusFor(flagged: number): ProjectStepStatus {
    if (flagged === 0) return "NOT_STARTED";
    if (flagged === total) return "COMPLETED";
    return "IN_PROGRESS";
  }
  const creditSent = sales.filter((s) => s.creditDocsSentAt != null).length;
  const clauseIssued = sales.filter((s) => s.clauseIssuedAt != null).length;
  result.set("credit-docs", statusFor(creditSent));
  result.set("clauses", statusFor(clauseIssued));
  return result;
}

async function loadDocumentCountByItemId(
  organizationId: string,
  stepItemIds: string[],
): Promise<Map<string, number>> {
  if (stepItemIds.length === 0) return new Map();
  // Dokumenta se kače na stavku spiska preko `entityType = "ProjectStepItem"`.
  // Fajl na samom koraku (bez stavke) se kači preko `entityType = "ProjectStep"`
  // i ne broji se ovde — to je dokument koraka u celini.
  const rows = await prisma.document.groupBy({
    by: ["entityId"],
    where: {
      organizationId,
      entityType: "ProjectStepItem",
      entityId: { in: stepItemIds },
      deletedAt: null,
    },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.entityId, r._count._all]));
}

/**
 * Lista svih koraka projekta — top-level i podkoraci, sa stavkama i
 * brojem okačenih dokumenata. Prazna lista znači da tok nije pokrenut.
 */
export async function listProjectSteps(input: {
  organizationId: string;
  projectId: string;
}): Promise<ProjectProcessResult> {
  await assertProjectOwned(input.organizationId, input.projectId);
  const rows = await prisma.projectStep.findMany({
    where: { projectId: input.projectId, organizationId: input.organizationId },
    include: stepIncludeArgs(),
    orderBy: [{ parentId: "asc" }, { sortOrder: "asc" }],
  });
  const itemIds = rows.flatMap((r) => r.items.map((i) => i.id));
  const [docCounts, derivedStatuses] = await Promise.all([
    loadDocumentCountByItemId(input.organizationId, itemIds),
    loadSalesDerivedStatuses(input.organizationId, input.projectId),
  ]);

  const childrenByParent = new Map<string, PrismaStepRow[]>();
  for (const row of rows) {
    if (!row.parentId) continue;
    const list = childrenByParent.get(row.parentId) ?? [];
    list.push(row);
    childrenByParent.set(row.parentId, list);
  }
  const topLevel = rows
    .filter((r) => r.parentId === null)
    .map((r) => toStepSummary(r, childrenByParent, docCounts, derivedStatuses))
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const progress = computeProjectProgress(topLevel.map((s) => ({ status: s.effectiveStatus })));
  const activeSteps = topLevel.filter((s) => s.effectiveStatus !== "NOT_APPLICABLE");
  const completedSteps = activeSteps.filter((s) => s.effectiveStatus === "COMPLETED").length;

  // Učitaj faze i izračunaj stanje svake.
  const phaseRows = await prisma.projectPhase.findMany({
    where: { organizationId: input.organizationId, projectId: input.projectId },
    include: {
      submittedByUser: { select: { id: true, name: true, email: true } },
      decidedByUser: { select: { id: true, name: true, email: true } },
    },
  });
  const states = new Map<ProjectPhaseKey, ProjectPhaseState>();
  for (const row of phaseRows) {
    states.set(row.phaseKey as ProjectPhaseKey, row.state as ProjectPhaseState);
  }
  const phaseRowByKey = new Map<ProjectPhaseKey, (typeof phaseRows)[number]>();
  for (const row of phaseRows) {
    phaseRowByKey.set(row.phaseKey as ProjectPhaseKey, row);
  }
  const phases: ProjectPhaseSummary[] = PROJECT_PHASE_TEMPLATE.map((tpl) => {
    const row = phaseRowByKey.get(tpl.key);
    const stepsInPhase = topLevel.filter((s) => s.phaseKey === tpl.key);
    const active = stepsInPhase.filter((s) => s.effectiveStatus !== "NOT_APPLICABLE");
    const done = active.filter((s) => s.effectiveStatus === "COMPLETED").length;
    const state = (row?.state as ProjectPhaseState | undefined) ?? "OPEN";
    return {
      key: tpl.key,
      order: tpl.order,
      state,
      locked: !isPhaseEditable(tpl.key, states) && state === "OPEN",
      submittedAt: row?.submittedAt ?? null,
      submittedByUserId: row?.submittedByUserId ?? null,
      submittedByUserName:
        row?.submittedByUser?.name ?? row?.submittedByUser?.email ?? null,
      decidedAt: row?.decidedAt ?? null,
      decidedByUserId: row?.decidedByUserId ?? null,
      decidedByUserName: row?.decidedByUser?.name ?? row?.decidedByUser?.email ?? null,
      returnReason: row?.returnReason ?? null,
      totalSteps: stepsInPhase.length,
      completedSteps: done,
      activeSteps: active.length,
      version: row?.version ?? 0,
    };
  });

  const currentKey = (() => {
    for (const phase of PROJECT_PHASE_TEMPLATE) {
      const state = states.get(phase.key) ?? "OPEN";
      if (state !== "APPROVED") return phase.key;
    }
    const last = PROJECT_PHASE_TEMPLATE[PROJECT_PHASE_TEMPLATE.length - 1];
    return last?.key ?? FALLBACK_PHASE_KEY;
  })();

  return {
    started: rows.length > 0,
    steps: topLevel,
    phases,
    currentPhaseKey: currentKey,
    progress,
    totalSteps: activeSteps.length,
    completedSteps,
  };
}

/**
 * Pokreće tok za projekat: dodaje sve korake iz standardnog šablona
 * koji još ne postoje. Bezbedno je zvati više puta — postojeći koraci
 * se ne diraju. Vraća kompletnu listu kao `listProjectSteps`.
 */
export async function startProjectProcess(input: {
  organizationId: string;
  projectId: string;
  actorUserId: string;
}): Promise<ProjectProcessResult> {
  await assertProjectOwned(input.organizationId, input.projectId);

  const existing = await prisma.projectStep.findMany({
    where: { projectId: input.projectId, templateKey: { not: null } },
    select: { templateKey: true, id: true },
  });
  const existingByKey = new Map(existing.map((r) => [r.templateKey as string, r.id]));

  const flat = flattenTemplate();
  const topLevelFlat = flat.filter((r) => r.parentKey === null);
  const nested = PROJECT_STEP_TEMPLATE;

  await prisma.$transaction(async (tx) => {
    // Pass 1 — top-level koraci.
    for (const [index, row] of topLevelFlat.entries()) {
      if (existingByKey.has(row.key)) continue;
      const step = await tx.projectStep.create({
        data: {
          organizationId: input.organizationId,
          projectId: input.projectId,
          templateKey: row.key,
          phaseKey: phaseKeyForStepTemplateKey(row.key),
          name: row.key,
          sortOrder: index,
          status: "NOT_STARTED",
        },
      });
      existingByKey.set(row.key, step.id);

      // Prateće stavke spiska dokumenata na ovom top-level koraku.
      const items = row.items ?? [];
      for (const [itemIndex, itemKey] of items.entries()) {
        await tx.projectStepItem.create({
          data: {
            organizationId: input.organizationId,
            stepId: step.id,
            label: itemKey,
            templateKey: itemKey,
            sortOrder: itemIndex,
          },
        });
      }
    }

    // Pass 2 — podkoraci. Potrebni su parent ID-jevi iz Pass 1.
    for (const parent of nested) {
      const children = parent.children ?? [];
      const parentId = existingByKey.get(parent.key);
      if (!parentId || children.length === 0) continue;
      const parentPhaseKey = phaseKeyForStepTemplateKey(parent.key);
      for (const [index, child] of children.entries()) {
        if (existingByKey.has(child.key)) continue;
        const step = await tx.projectStep.create({
          data: {
            organizationId: input.organizationId,
            projectId: input.projectId,
            parentId,
            templateKey: child.key,
            phaseKey: parentPhaseKey,
            name: child.key,
            sortOrder: index,
            status: "NOT_STARTED",
          },
        });
        existingByKey.set(child.key, step.id);
        const items = child.items ?? [];
        for (const [itemIndex, itemKey] of items.entries()) {
          await tx.projectStepItem.create({
            data: {
              organizationId: input.organizationId,
              stepId: step.id,
              label: itemKey,
              templateKey: itemKey,
              sortOrder: itemIndex,
            },
          });
        }
      }
    }
  });

  // Kreiraj 5 faza u `OPEN` stanju ako ne postoje.
  await ensureProjectPhases({
    organizationId: input.organizationId,
    projectId: input.projectId,
  });

  await recordAudit({
    action: "project.process_started",
    entityType: "Project",
    entityId: input.projectId,
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    metadata: {
      addedKeys: flat.map((r) => r.key).filter((k) => !existing.some((e) => e.templateKey === k)),
    },
  });

  return listProjectSteps({
    organizationId: input.organizationId,
    projectId: input.projectId,
  });
}

// ---------------------------------------------------------------------------
// Dodavanje / izmena / brisanje koraka
// ---------------------------------------------------------------------------

export interface CreateProjectStepInput {
  organizationId: string;
  projectId: string;
  actorUserId: string;
  parentId: string | null;
  name: string;
  description?: string | null;
  buildingId?: string | null;
}

export async function createProjectStep(
  input: CreateProjectStepInput,
): Promise<ProjectStepSummary> {
  await assertProjectOwned(input.organizationId, input.projectId);
  const name = input.name.trim();
  if (!name) {
    throw DomainErrors.validation("Naziv koraka ne može biti prazan.", {
      name: ["Naziv je obavezan."],
    });
  }
  if (name.length > 160) {
    throw DomainErrors.validation("Naziv koraka ne sme biti duži od 160 znakova.", {
      name: ["Najviše 160 znakova."],
    });
  }

  let parent: { id: string; phaseKey: ProjectPhaseKey } | null = null;
  if (input.parentId) {
    const row = await prisma.projectStep.findFirst({
      where: { id: input.parentId, projectId: input.projectId },
      select: { id: true, parentId: true, phaseKey: true, templateKey: true },
    });
    if (!row) throw DomainErrors.notFound("Korak");
    if (row.parentId) {
      throw DomainErrors.badRequest("Podkorak ne može imati svoje podkorake.");
    }
    const parentPhaseKey = row.phaseKey
      ? (row.phaseKey as ProjectPhaseKey)
      : phaseKeyForStepTemplateKey(row.templateKey);
    parent = { id: row.id, phaseKey: parentPhaseKey };
    // Kreiranje podkoraka je unos u fazu roditelja — mora biti otvorena.
    const states = await loadProjectPhaseStates(input.organizationId, input.projectId);
    if (!isPhaseEditable(parentPhaseKey, states)) {
      throw DomainErrors.forbidden(
        "Korak je u zaključanoj fazi. Unos nije moguć dok se faza ne otključa.",
      );
    }
  } else {
    // Nov top-level korak — pada u Fazu 3 (Gradnja i prodaja) po default-u.
    // Mora i tamo faza biti otvorena.
    const states = await loadProjectPhaseStates(input.organizationId, input.projectId);
    if (!isPhaseEditable(FALLBACK_PHASE_KEY, states)) {
      throw DomainErrors.forbidden(
        "Faza u koju pokušavate da dodate korak je zaključana.",
      );
    }
  }

  if (input.buildingId) {
    const bld = await prisma.building.findFirst({
      where: { id: input.buildingId, projectId: input.projectId },
      select: { id: true },
    });
    if (!bld) throw DomainErrors.notFound("Objekat");
  }

  const lastOrder = await prisma.projectStep.aggregate({
    where: {
      projectId: input.projectId,
      parentId: parent?.id ?? null,
    },
    _max: { sortOrder: true },
  });

  const created = await prisma.projectStep.create({
    data: {
      organizationId: input.organizationId,
      projectId: input.projectId,
      parentId: parent?.id ?? null,
      phaseKey: parent ? parent.phaseKey : FALLBACK_PHASE_KEY,
      name,
      description: input.description?.trim() || null,
      buildingId: input.buildingId ?? null,
      sortOrder: (lastOrder._max.sortOrder ?? -1) + 1,
      status: "NOT_STARTED",
    },
    include: stepIncludeArgs(),
  });

  await recordAudit({
    action: "project.step_created",
    entityType: "ProjectStep",
    entityId: created.id,
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    newValues: { name, parentId: parent?.id ?? null },
  });

  return toStepSummary(created, new Map(), new Map());
}

export interface UpdateProjectStepInput {
  organizationId: string;
  stepId: string;
  actorUserId: string;
  version: number;
  patch: {
    name?: string;
    description?: string | null;
    status?: ProjectStepStatus;
    dueDate?: Date | null;
    assignedUserId?: string | null;
    buildingId?: string | null;
    decisionNumber?: string | null;
    decisionIssuer?: string | null;
    decisionDate?: Date | null;
    decisionValidUntil?: Date | null;
    notes?: string | null;
  };
}

export async function updateProjectStep(
  input: UpdateProjectStepInput,
): Promise<ProjectStepSummary> {
  const row = await prisma.projectStep.findFirst({
    where: { id: input.stepId, organizationId: input.organizationId },
    select: {
      id: true,
      projectId: true,
      parentId: true,
      version: true,
      children: { select: { id: true } },
    },
  });
  if (!row) throw DomainErrors.notFound("Korak");
  if (row.version !== input.version) {
    throw DomainErrors.optimisticLock();
  }

  await assertStepPhaseEditable({
    organizationId: input.organizationId,
    projectId: row.projectId,
    stepId: row.id,
  });

  const hasChildren = row.children.length > 0;

  if (input.patch.status !== undefined && hasChildren) {
    throw DomainErrors.badRequest(
      "Korak sa podkoracima nema sopstveni status — status se računa iz podkoraka.",
    );
  }

  if (input.patch.buildingId !== undefined && input.patch.buildingId !== null) {
    const bld = await prisma.building.findFirst({
      where: { id: input.patch.buildingId, projectId: row.projectId },
      select: { id: true },
    });
    if (!bld) throw DomainErrors.notFound("Objekat");
  }

  if (input.patch.assignedUserId !== undefined && input.patch.assignedUserId !== null) {
    const user = await prisma.user.findFirst({
      where: {
        id: input.patch.assignedUserId,
        memberships: { some: { organizationId: input.organizationId } },
      },
      select: { id: true },
    });
    if (!user) throw DomainErrors.notFound("Korisnik");
  }

  const nextStatus = input.patch.status;
  const now = new Date();
  const statusTimestamps: { startedAt?: Date | null; completedAt?: Date | null } = {};
  if (nextStatus === "IN_PROGRESS") {
    statusTimestamps.startedAt = now;
    statusTimestamps.completedAt = null;
  } else if (nextStatus === "COMPLETED") {
    statusTimestamps.completedAt = now;
  } else if (nextStatus === "NOT_STARTED" || nextStatus === "NOT_APPLICABLE") {
    statusTimestamps.startedAt = null;
    statusTimestamps.completedAt = null;
  }

  const updated = await prisma.projectStep.update({
    where: { id: input.stepId },
    data: {
      name: input.patch.name?.trim() || undefined,
      description:
        input.patch.description === undefined ? undefined : input.patch.description?.trim() || null,
      status: hasChildren ? undefined : nextStatus,
      dueDate: input.patch.dueDate === undefined ? undefined : input.patch.dueDate,
      assignedUserId:
        input.patch.assignedUserId === undefined ? undefined : input.patch.assignedUserId,
      buildingId: input.patch.buildingId === undefined ? undefined : input.patch.buildingId,
      decisionNumber:
        input.patch.decisionNumber === undefined
          ? undefined
          : input.patch.decisionNumber?.trim() || null,
      decisionIssuer:
        input.patch.decisionIssuer === undefined
          ? undefined
          : input.patch.decisionIssuer?.trim() || null,
      decisionDate: input.patch.decisionDate === undefined ? undefined : input.patch.decisionDate,
      decisionValidUntil:
        input.patch.decisionValidUntil === undefined ? undefined : input.patch.decisionValidUntil,
      notes: input.patch.notes === undefined ? undefined : input.patch.notes?.trim() || null,
      version: { increment: 1 },
      ...statusTimestamps,
    },
    include: stepIncludeArgs(),
  });

  await recordAudit({
    action: "project.step_updated",
    entityType: "ProjectStep",
    entityId: updated.id,
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    newValues: input.patch as Record<string, unknown>,
  });

  const docCounts = await loadDocumentCountByItemId(
    input.organizationId,
    updated.items.map((i) => i.id),
  );
  return toStepSummary(updated, new Map(), docCounts);
}

export async function deleteProjectStep(input: {
  organizationId: string;
  stepId: string;
  actorUserId: string;
}): Promise<void> {
  const row = await prisma.projectStep.findFirst({
    where: { id: input.stepId, organizationId: input.organizationId },
    select: { id: true, templateKey: true, projectId: true },
  });
  if (!row) throw DomainErrors.notFound("Korak");
  await assertStepPhaseEditable({
    organizationId: input.organizationId,
    projectId: row.projectId,
    stepId: row.id,
  });
  await prisma.projectStep.delete({ where: { id: input.stepId } });
  await recordAudit({
    action: "project.step_deleted",
    entityType: "ProjectStep",
    entityId: row.id,
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    previousValues: { templateKey: row.templateKey, projectId: row.projectId },
  });
}

// ---------------------------------------------------------------------------
// Stavke spiska dokumenata
// ---------------------------------------------------------------------------

export async function addProjectStepItem(input: {
  organizationId: string;
  stepId: string;
  actorUserId: string;
  label: string;
}): Promise<ProjectStepItemSummary> {
  const label = input.label.trim();
  if (!label) {
    throw DomainErrors.validation("Opis stavke je obavezan.", {
      label: ["Opis je obavezan."],
    });
  }
  if (label.length > 160) {
    throw DomainErrors.validation("Opis stavke ne sme biti duži od 160 znakova.", {
      label: ["Najviše 160 znakova."],
    });
  }
  const step = await prisma.projectStep.findFirst({
    where: { id: input.stepId, organizationId: input.organizationId },
    select: { id: true, projectId: true },
  });
  if (!step) throw DomainErrors.notFound("Korak");
  await assertStepPhaseEditable({
    organizationId: input.organizationId,
    projectId: step.projectId,
    stepId: step.id,
  });

  const last = await prisma.projectStepItem.aggregate({
    where: { stepId: input.stepId },
    _max: { sortOrder: true },
  });

  const created = await prisma.projectStepItem.create({
    data: {
      organizationId: input.organizationId,
      stepId: input.stepId,
      label,
      sortOrder: (last._max.sortOrder ?? -1) + 1,
    },
  });
  await recordAudit({
    action: "project.step_item_added",
    entityType: "ProjectStepItem",
    entityId: created.id,
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    newValues: { label },
  });
  return {
    id: created.id,
    label: created.label,
    templateKey: created.templateKey,
    sortOrder: created.sortOrder,
    notRequired: created.notRequired,
    notes: created.notes,
    documentCount: 0,
  };
}

export async function updateProjectStepItem(input: {
  organizationId: string;
  itemId: string;
  actorUserId: string;
  patch: {
    label?: string;
    notRequired?: boolean;
    notes?: string | null;
  };
}): Promise<ProjectStepItemSummary> {
  const row = await prisma.projectStepItem.findFirst({
    where: { id: input.itemId, organizationId: input.organizationId },
    select: { id: true, stepId: true, step: { select: { projectId: true } } },
  });
  if (!row) throw DomainErrors.notFound("Stavka");
  await assertStepPhaseEditable({
    organizationId: input.organizationId,
    projectId: row.step.projectId,
    stepId: row.stepId,
  });
  const updated = await prisma.projectStepItem.update({
    where: { id: input.itemId },
    data: {
      label: input.patch.label?.trim() || undefined,
      notRequired: input.patch.notRequired,
      notes: input.patch.notes === undefined ? undefined : input.patch.notes?.trim() || null,
    },
  });
  await recordAudit({
    action: "project.step_item_updated",
    entityType: "ProjectStepItem",
    entityId: updated.id,
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    newValues: input.patch as Record<string, unknown>,
  });
  const docCounts = await loadDocumentCountByItemId(input.organizationId, [updated.id]);
  return {
    id: updated.id,
    label: updated.label,
    templateKey: updated.templateKey,
    sortOrder: updated.sortOrder,
    notRequired: updated.notRequired,
    notes: updated.notes,
    documentCount: docCounts.get(updated.id) ?? 0,
  };
}

export async function deleteProjectStepItem(input: {
  organizationId: string;
  itemId: string;
  actorUserId: string;
}): Promise<void> {
  const row = await prisma.projectStepItem.findFirst({
    where: { id: input.itemId, organizationId: input.organizationId },
    select: {
      id: true,
      stepId: true,
      label: true,
      step: { select: { projectId: true } },
    },
  });
  if (!row) throw DomainErrors.notFound("Stavka");
  await assertStepPhaseEditable({
    organizationId: input.organizationId,
    projectId: row.step.projectId,
    stepId: row.stepId,
  });
  await prisma.projectStepItem.delete({ where: { id: input.itemId } });
  await recordAudit({
    action: "project.step_item_deleted",
    entityType: "ProjectStepItem",
    entityId: row.id,
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    previousValues: { label: row.label },
  });
}

/**
 * Sažetak toka za sidrište na strani projekta i u listi projekata.
 * Nikad ne baca — vraća `{ started: false }` kad nema koraka.
 */
export async function loadProjectProcessSummary(input: {
  organizationId: string;
  projectId: string;
}): Promise<{
  started: boolean;
  progress: number;
  totalSteps: number;
  completedSteps: number;
  currentStepName: string | null;
  currentStepKey: string | null;
  overdueCount: number;
  currentPhaseKey: ProjectPhaseKey;
  currentPhaseOrder: number;
  currentPhaseState: ProjectPhaseState;
  totalPhases: number;
}> {
  const rows = await prisma.projectStep.findMany({
    where: {
      organizationId: input.organizationId,
      projectId: input.projectId,
      parentId: null,
    },
    select: {
      id: true,
      templateKey: true,
      phaseKey: true,
      name: true,
      sortOrder: true,
      status: true,
      dueDate: true,
      children: { select: { status: true, dueDate: true } },
    },
    orderBy: { sortOrder: "asc" },
  });
  const phaseStates = await loadProjectPhaseStates(input.organizationId, input.projectId);
  const totalPhases = PROJECT_PHASE_TEMPLATE.length;
  const currentPhase = (() => {
    for (const phase of PROJECT_PHASE_TEMPLATE) {
      const state = phaseStates.get(phase.key) ?? "OPEN";
      if (state !== "APPROVED") return { key: phase.key, order: phase.order, state };
    }
    const last = PROJECT_PHASE_TEMPLATE[PROJECT_PHASE_TEMPLATE.length - 1]!;
    return { key: last.key, order: last.order, state: "APPROVED" as ProjectPhaseState };
  })();
  if (rows.length === 0) {
    return {
      started: false,
      progress: 0,
      totalSteps: 0,
      completedSteps: 0,
      currentStepName: null,
      currentStepKey: null,
      overdueCount: 0,
      currentPhaseKey: currentPhase.key,
      currentPhaseOrder: currentPhase.order,
      currentPhaseState: currentPhase.state,
      totalPhases,
    };
  }
  const derivedStatuses = await loadSalesDerivedStatuses(input.organizationId, input.projectId);
  const now = Date.now();
  let overdueCount = 0;
  const topLevel = rows.map((row) => {
    const derived = row.templateKey ? derivedStatuses.get(row.templateKey) : null;
    const ownStatus = row.status as ProjectStepStatus;
    const autoStatus = derived != null && ownStatus !== "NOT_APPLICABLE" ? derived : ownStatus;
    const effective = row.children.length
      ? computeStepStatus(row.children.map((c) => c.status as ProjectStepStatus))
      : autoStatus;
    const due = row.dueDate ? row.dueDate.getTime() : null;
    if (due !== null && due < now && effective !== "COMPLETED" && effective !== "NOT_APPLICABLE") {
      overdueCount += 1;
    }
    return { ...row, effective };
  });
  const progress = computeProjectProgress(topLevel.map((s) => ({ status: s.effective })));
  const activeSteps = topLevel.filter((s) => s.effective !== "NOT_APPLICABLE");
  const completedSteps = activeSteps.filter((s) => s.effective === "COMPLETED").length;
  const current =
    topLevel.find((s) => s.effective === "IN_PROGRESS") ??
    topLevel.find((s) => s.effective === "NOT_STARTED");
  return {
    started: true,
    progress,
    totalSteps: activeSteps.length,
    completedSteps,
    currentStepName: current?.name ?? null,
    currentStepKey: current?.templateKey ?? null,
    overdueCount,
    currentPhaseKey: currentPhase.key,
    currentPhaseOrder: currentPhase.order,
    currentPhaseState: currentPhase.state,
    totalPhases,
  };
}

/** @internal — izložen testu da potvrdi da je šablon stabilan. */
export const _internals = { isTemplateStepKey, PROJECT_STEP_STATUSES };
