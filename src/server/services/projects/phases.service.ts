import "server-only";

import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";
import { recordAudit } from "@/server/audit/audit";
import { notifyMany } from "@/server/services/notifications.service";
import {
  PROJECT_PHASE_TEMPLATE,
  isPhaseEditable,
  phaseKeyForStepTemplateKey,
  phaseOrder,
  type ProjectPhaseKey,
  type ProjectPhaseState,
} from "@/lib/projects/process-template";
import {
  ensureProjectPhases,
  loadProjectPhaseStates,
} from "@/server/services/projects/process.service";
import {
  ALL_ROLE_NAMES,
  computeAllowedPermissionsForRole,
  type RoleName,
} from "@/server/services/permissions/role-overrides.service";

/**
 * Tok projekta — potvrda faza (Faza 5 "Tok projekta plus").
 *
 * Faza je nezavisna od pojedinačnih koraka. Pet faza (`phase-1` .. `phase-5`)
 * ima tri stanja: `OPEN` (slobodan unos), `SUBMITTED` (čeka vlasnika,
 * koraci su "zamrznuti"), `APPROVED` (zatvoreno, sledeća faza se otvara).
 *
 * Servis radi sve prelaze i beleži u reviziju. Dozvole se proveravaju u
 * rute sloju (`project.phase_submit` za slanje, `project.phase_approve`
 * za potvrdu, vraćanje i ponovno otvaranje).
 */

async function assertProjectOwned(organizationId: string, projectId: string): Promise<void> {
  const project = await prisma.project.findFirst({
    where: { id: projectId, organizationId },
    select: { id: true },
  });
  if (!project) throw DomainErrors.notFound("Projekat");
}

function assertKnownPhase(phaseKey: string): asserts phaseKey is ProjectPhaseKey {
  if (!PROJECT_PHASE_TEMPLATE.some((p) => p.key === phaseKey)) {
    throw DomainErrors.badRequest("Nepoznata šifra faze.");
  }
}

interface ActionInput {
  organizationId: string;
  projectId: string;
  phaseKey: string;
  actorUserId: string;
}

/**
 * Lista imena koraka koji ne mogu da završe fazu (status nije COMPLETED
 * i nije NOT_APPLICABLE). Vraća prazan niz kada je sve spremno.
 */
export async function findBlockingStepsForPhase(input: {
  organizationId: string;
  projectId: string;
  phaseKey: ProjectPhaseKey;
}): Promise<{ id: string; name: string; templateKey: string | null }[]> {
  const steps = await prisma.projectStep.findMany({
    where: {
      organizationId: input.organizationId,
      projectId: input.projectId,
      parentId: null,
    },
    select: {
      id: true,
      name: true,
      templateKey: true,
      phaseKey: true,
      status: true,
      children: { select: { status: true } },
    },
    orderBy: { sortOrder: "asc" },
  });
  const blocking: { id: string; name: string; templateKey: string | null }[] = [];
  for (const step of steps) {
    const stepPhaseKey =
      (step.phaseKey as ProjectPhaseKey | null) ??
      phaseKeyForStepTemplateKey(step.templateKey);
    if (stepPhaseKey !== input.phaseKey) continue;
    if (step.children.length > 0) {
      const statuses = step.children.map((c) => c.status);
      const allDone = statuses.every((s) => s === "COMPLETED" || s === "NOT_APPLICABLE");
      if (!allDone) {
        blocking.push({ id: step.id, name: step.name, templateKey: step.templateKey });
      }
    } else {
      if (step.status !== "COMPLETED" && step.status !== "NOT_APPLICABLE") {
        blocking.push({ id: step.id, name: step.name, templateKey: step.templateKey });
      }
    }
  }
  return blocking;
}

async function loadPhaseRow(
  organizationId: string,
  projectId: string,
  phaseKey: ProjectPhaseKey,
) {
  // Lenjo kreiranje faza: čim neko dodirne potvrdu, red postoji.
  await ensureProjectPhases({ organizationId, projectId });
  const row = await prisma.projectPhase.findFirst({
    where: { organizationId, projectId, phaseKey },
    include: {
      submittedByUser: { select: { id: true, name: true, email: true } },
      decidedByUser: { select: { id: true, name: true, email: true } },
    },
  });
  if (!row) throw DomainErrors.notFound("Faza");
  return row;
}

async function loadPhaseRecipients(input: {
  organizationId: string;
  projectId: string;
  permission: "project.phase_approve" | "project.phase_submit";
  excludeUserId?: string | null;
}): Promise<string[]> {
  // "Koga obaveštavati." Potvrdu šalju vlasnici/administratori; slanje
  // dobijaju oni koji mogu da pošalju fazu (rukovodioci) + kreator
  // projekta kao sigurni fallback. Tenant je sam sebi filter — čitamo
  // samo one članove koji imaju traženu dozvolu kroz ulogu.
  const org = await prisma.organization.findUnique({
    where: { id: input.organizationId },
    select: {
      id: true,
      members: { select: { userId: true, role: true } },
    },
  });
  if (!org) return [];
  const isRoleName = (value: string): value is RoleName =>
    (ALL_ROLE_NAMES as readonly string[]).includes(value);
  const recipients = new Set<string>();
  for (const member of org.members) {
    if (!isRoleName(member.role)) continue;
    const allowed = await computeAllowedPermissionsForRole(member.role);
    if (
      (allowed as readonly string[]).includes(input.permission) &&
      member.userId !== input.excludeUserId
    ) {
      recipients.add(member.userId);
    }
  }
  const project = await prisma.project.findFirst({
    where: { id: input.projectId, organizationId: input.organizationId },
    select: { createdByUserId: true },
  });
  if (project?.createdByUserId && project.createdByUserId !== input.excludeUserId) {
    recipients.add(project.createdByUserId);
  }
  return [...recipients];
}

/**
 * Šalje fazu na potvrdu. Dozvola: `project.phase_submit`. Faza mora biti
 * otvorena i ne sme biti zaključana prethodnom.
 */
export async function submitProjectPhase(
  input: ActionInput,
): Promise<{ state: ProjectPhaseState; blocking: { id: string; name: string }[] }> {
  assertKnownPhase(input.phaseKey);
  await assertProjectOwned(input.organizationId, input.projectId);
  const row = await loadPhaseRow(input.organizationId, input.projectId, input.phaseKey);
  const states = await loadProjectPhaseStates(input.organizationId, input.projectId);
  if (!isPhaseEditable(input.phaseKey, states)) {
    const current = states.get(input.phaseKey) ?? "OPEN";
    if (current === "SUBMITTED") {
      throw DomainErrors.badRequest("Faza je već poslata na potvrdu.");
    }
    if (current === "APPROVED") {
      throw DomainErrors.badRequest("Faza je već potvrđena.");
    }
    throw DomainErrors.forbidden("Faza je zaključana dok se prethodna ne potvrdi.");
  }
  const blocking = await findBlockingStepsForPhase({
    organizationId: input.organizationId,
    projectId: input.projectId,
    phaseKey: input.phaseKey,
  });
  if (blocking.length > 0) {
    throw DomainErrors.badRequest(
      `Pre slanja faze završite ili označite kao "Ne primenjuje se": ${blocking
        .map((s) => s.name)
        .join(", ")}`,
    );
  }
  const now = new Date();
  await prisma.projectPhase.update({
    where: { id: row.id },
    data: {
      state: "SUBMITTED",
      submittedAt: now,
      submittedByUserId: input.actorUserId,
      returnReason: null,
      decidedAt: null,
      decidedByUserId: null,
      version: { increment: 1 },
    },
  });
  await recordAudit({
    action: "project.phase_submitted",
    entityType: "ProjectPhase",
    entityId: row.id,
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    metadata: { phaseKey: input.phaseKey, order: phaseOrder(input.phaseKey) },
  });
  const recipients = await loadPhaseRecipients({
    organizationId: input.organizationId,
    projectId: input.projectId,
    permission: "project.phase_approve",
    excludeUserId: input.actorUserId,
  });
  if (recipients.length > 0) {
    const project = await prisma.project.findUnique({
      where: { id: input.projectId },
      select: { name: true },
    });
    await notifyMany(recipients, {
      organizationId: input.organizationId,
      category: "TASK",
      title: `Faza ${phaseOrder(input.phaseKey)} čeka potvrdu`,
      message: `Projekat: ${project?.name ?? ""}`.trim(),
      entityType: "Project",
      entityId: input.projectId,
      actionUrl: `/projekti/${input.projectId}/tok`,
    });
  }
  return { state: "SUBMITTED", blocking: [] };
}

/**
 * Potvrđuje fazu. Dozvola: `project.phase_approve`. Faza mora biti u
 * stanju `SUBMITTED`.
 */
export async function approveProjectPhase(input: ActionInput): Promise<void> {
  assertKnownPhase(input.phaseKey);
  await assertProjectOwned(input.organizationId, input.projectId);
  const row = await loadPhaseRow(input.organizationId, input.projectId, input.phaseKey);
  if (row.state !== "SUBMITTED") {
    throw DomainErrors.badRequest("Faza mora da bude poslata na potvrdu pre potvrde.");
  }
  const now = new Date();
  await prisma.projectPhase.update({
    where: { id: row.id },
    data: {
      state: "APPROVED",
      decidedAt: now,
      decidedByUserId: input.actorUserId,
      returnReason: null,
      version: { increment: 1 },
    },
  });
  await recordAudit({
    action: "project.phase_approved",
    entityType: "ProjectPhase",
    entityId: row.id,
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    metadata: { phaseKey: input.phaseKey, order: phaseOrder(input.phaseKey) },
  });
  if (row.submittedByUserId && row.submittedByUserId !== input.actorUserId) {
    const project = await prisma.project.findUnique({
      where: { id: input.projectId },
      select: { name: true },
    });
    await notifyMany([row.submittedByUserId], {
      organizationId: input.organizationId,
      category: "TASK",
      title: `Faza ${phaseOrder(input.phaseKey)} je potvrđena`,
      message: `Projekat: ${project?.name ?? ""}`.trim(),
      entityType: "Project",
      entityId: input.projectId,
      actionUrl: `/projekti/${input.projectId}/tok`,
    });
  }
}

/**
 * Vraća fazu rukovodiocu uz obavezan razlog. Dozvola:
 * `project.phase_approve`. Faza mora biti `SUBMITTED`.
 */
export async function returnProjectPhase(
  input: ActionInput & { reason: string },
): Promise<void> {
  assertKnownPhase(input.phaseKey);
  await assertProjectOwned(input.organizationId, input.projectId);
  const reason = input.reason.trim();
  if (!reason) {
    throw DomainErrors.validation("Razlog vraćanja je obavezan.", {
      reason: ["Razlog je obavezan."],
    });
  }
  if (reason.length > 500) {
    throw DomainErrors.validation("Razlog ne sme biti duži od 500 znakova.", {
      reason: ["Najviše 500 znakova."],
    });
  }
  const row = await loadPhaseRow(input.organizationId, input.projectId, input.phaseKey);
  if (row.state !== "SUBMITTED") {
    throw DomainErrors.badRequest("Faza mora da bude poslata na potvrdu pre vraćanja.");
  }
  await prisma.projectPhase.update({
    where: { id: row.id },
    data: {
      state: "OPEN",
      returnReason: reason,
      decidedAt: new Date(),
      decidedByUserId: input.actorUserId,
      version: { increment: 1 },
    },
  });
  await recordAudit({
    action: "project.phase_returned",
    entityType: "ProjectPhase",
    entityId: row.id,
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    metadata: { phaseKey: input.phaseKey, order: phaseOrder(input.phaseKey), reason },
  });
  if (row.submittedByUserId && row.submittedByUserId !== input.actorUserId) {
    const project = await prisma.project.findUnique({
      where: { id: input.projectId },
      select: { name: true },
    });
    await notifyMany([row.submittedByUserId], {
      organizationId: input.organizationId,
      category: "TASK",
      title: `Faza ${phaseOrder(input.phaseKey)} vraćena na doradu`,
      message: `${project?.name ?? ""} · ${reason}`.trim(),
      entityType: "Project",
      entityId: input.projectId,
      actionUrl: `/projekti/${input.projectId}/tok`,
    });
  }
}

/**
 * Ponovo otvara potvrđenu fazu uz obavezan razlog. Dozvola:
 * `project.phase_approve`. Automatski zaključava kasnije faze: one koje
 * su `APPROVED` ostaju tako (vlasnik svaku mora ručno ponovo otvoriti),
 * a `SUBMITTED` se vraća u `OPEN` da se usklade sa novim stanjem.
 */
export async function reopenProjectPhase(
  input: ActionInput & { reason: string },
): Promise<void> {
  assertKnownPhase(input.phaseKey);
  await assertProjectOwned(input.organizationId, input.projectId);
  const reason = input.reason.trim();
  if (!reason) {
    throw DomainErrors.validation("Razlog ponovnog otvaranja je obavezan.", {
      reason: ["Razlog je obavezan."],
    });
  }
  if (reason.length > 500) {
    throw DomainErrors.validation("Razlog ne sme biti duži od 500 znakova.", {
      reason: ["Najviše 500 znakova."],
    });
  }
  const row = await loadPhaseRow(input.organizationId, input.projectId, input.phaseKey);
  if (row.state !== "APPROVED") {
    throw DomainErrors.badRequest("Ponovno otvaranje je dozvoljeno samo potvrđenoj fazi.");
  }
  const order = phaseOrder(input.phaseKey);
  // Vraćamo ovu fazu i spuštamo bilo koju kasniju SUBMITTED fazu u OPEN,
  // kako bi aplikacija konzistentno pokazivala da je ovo trenutna.
  const laterSubmitted = await prisma.projectPhase.findMany({
    where: {
      organizationId: input.organizationId,
      projectId: input.projectId,
      state: "SUBMITTED",
    },
    select: { id: true, phaseKey: true },
  });
  const now = new Date();
  await prisma.$transaction([
    prisma.projectPhase.update({
      where: { id: row.id },
      data: {
        state: "OPEN",
        returnReason: reason,
        decidedAt: now,
        decidedByUserId: input.actorUserId,
        submittedAt: null,
        submittedByUserId: null,
        version: { increment: 1 },
      },
    }),
    ...laterSubmitted
      .filter((p) => phaseOrder(p.phaseKey as ProjectPhaseKey) > order)
      .map((p) =>
        prisma.projectPhase.update({
          where: { id: p.id },
          data: {
            state: "OPEN",
            submittedAt: null,
            submittedByUserId: null,
            version: { increment: 1 },
          },
        }),
      ),
  ]);
  await recordAudit({
    action: "project.phase_reopened",
    entityType: "ProjectPhase",
    entityId: row.id,
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    metadata: { phaseKey: input.phaseKey, order, reason },
  });
  // Obavesti rukovodioce da je faza ponovo otvorena.
  const recipients = await loadPhaseRecipients({
    organizationId: input.organizationId,
    projectId: input.projectId,
    permission: "project.phase_submit",
    excludeUserId: input.actorUserId,
  });
  if (recipients.length > 0) {
    const project = await prisma.project.findUnique({
      where: { id: input.projectId },
      select: { name: true },
    });
    await notifyMany(recipients, {
      organizationId: input.organizationId,
      category: "TASK",
      title: `Faza ${order} je ponovo otvorena`,
      message: `${project?.name ?? ""} · ${reason}`.trim(),
      entityType: "Project",
      entityId: input.projectId,
      actionUrl: `/projekti/${input.projectId}/tok`,
    });
  }
}
