"use server";

import { revalidatePath } from "next/cache";

import { requireSuperAdmin } from "@/server/permissions/require";
import { recordAudit } from "@/server/audit/audit";
import {
  activateModule,
  cancelSchedule,
  deactivateModule,
  scheduleActivation,
  scheduleDeactivation,
  startTrial,
  suspendModule,
  unsuspendModule,
} from "@/server/services/modules/module-state.service";
import { reconcileAfterReactivation } from "@/server/services/integrations/outbox.service";
import type { ModuleId } from "@/modules/types";

const MODULE_IDS: ReadonlyArray<ModuleId> = [
  "core",
  "sales",
  "projects",
  "finance",
  "manager",
];

function assertValidModule(input: FormDataEntryValue | null): ModuleId {
  const value = String(input ?? "");
  if (!MODULE_IDS.includes(value as ModuleId)) {
    throw new Error(`Nepoznat modul: ${value}`);
  }
  return value as ModuleId;
}

function assertOrgId(input: FormDataEntryValue | null): string {
  const value = String(input ?? "").trim();
  if (!value) throw new Error("organizationId je obavezan.");
  return value;
}

async function revalidateOrg(organizationId: string): Promise<void> {
  revalidatePath(`/administracija/organizacije/${organizationId}/moduli`);
  revalidatePath(`/administracija/organizacije/${organizationId}/funkcionalnosti`);
  revalidatePath(`/administracija/organizacije/${organizationId}/aktivnost`);
}

export async function activateModuleAction(formData: FormData): Promise<void> {
  const ctx = await requireSuperAdmin();
  const organizationId = assertOrgId(formData.get("organizationId"));
  const moduleId = assertValidModule(formData.get("moduleId"));
  const reason = String(formData.get("reason") ?? "").trim() || null;

  await activateModule(organizationId, moduleId, {
    actorUserId: ctx.session.user.id,
    reason,
  });
  // Faza 8 — posle reaktivacije vrati SKIPPED outbox događaje u PENDING.
  const reconcileResult = await reconcileAfterReactivation({
    organizationId,
    moduleId,
  });
  await recordAudit({
    action: "platform.module_activated",
    entityType: "OrganizationModule",
    entityId: `${organizationId}:${moduleId}`,
    organizationId,
    actorUserId: ctx.session.user.id,
    metadata: { moduleId, reason, outboxRequeued: reconcileResult.requeued },
  });
  await revalidateOrg(organizationId);
}

export async function deactivateModuleAction(formData: FormData): Promise<void> {
  const ctx = await requireSuperAdmin();
  const organizationId = assertOrgId(formData.get("organizationId"));
  const moduleId = assertValidModule(formData.get("moduleId"));
  const reason = String(formData.get("reason") ?? "").trim() || null;

  await deactivateModule(organizationId, moduleId, {
    actorUserId: ctx.session.user.id,
    reason,
  });
  await recordAudit({
    action: "platform.module_deactivated",
    entityType: "OrganizationModule",
    entityId: `${organizationId}:${moduleId}`,
    organizationId,
    actorUserId: ctx.session.user.id,
    metadata: { moduleId, reason },
  });
  await revalidateOrg(organizationId);
}

export async function suspendModuleAction(formData: FormData): Promise<void> {
  const ctx = await requireSuperAdmin();
  const organizationId = assertOrgId(formData.get("organizationId"));
  const moduleId = assertValidModule(formData.get("moduleId"));
  const suspendedReason = String(formData.get("suspendedReason") ?? "").trim();
  if (!suspendedReason) {
    throw new Error("Razlog suspenzije je obavezan.");
  }
  const reason = String(formData.get("reason") ?? "").trim() || null;

  await suspendModule(organizationId, moduleId, {
    actorUserId: ctx.session.user.id,
    reason,
    suspendedReason,
  });
  await recordAudit({
    action: "platform.module_suspended",
    entityType: "OrganizationModule",
    entityId: `${organizationId}:${moduleId}`,
    organizationId,
    actorUserId: ctx.session.user.id,
    metadata: { moduleId, suspendedReason, reason },
  });
  await revalidateOrg(organizationId);
}

export async function unsuspendModuleAction(formData: FormData): Promise<void> {
  const ctx = await requireSuperAdmin();
  const organizationId = assertOrgId(formData.get("organizationId"));
  const moduleId = assertValidModule(formData.get("moduleId"));
  const reason = String(formData.get("reason") ?? "").trim() || null;

  await unsuspendModule(organizationId, moduleId, {
    actorUserId: ctx.session.user.id,
    reason,
  });
  const reconcileResult = await reconcileAfterReactivation({
    organizationId,
    moduleId,
  });
  await recordAudit({
    action: "platform.module_unsuspended",
    entityType: "OrganizationModule",
    entityId: `${organizationId}:${moduleId}`,
    organizationId,
    actorUserId: ctx.session.user.id,
    metadata: { moduleId, reason, outboxRequeued: reconcileResult.requeued },
  });
  await revalidateOrg(organizationId);
}

export async function startTrialAction(formData: FormData): Promise<void> {
  const ctx = await requireSuperAdmin();
  const organizationId = assertOrgId(formData.get("organizationId"));
  const moduleId = assertValidModule(formData.get("moduleId"));
  const days = Number.parseInt(String(formData.get("trialDays") ?? "30"), 10);
  if (!Number.isFinite(days) || days <= 0) {
    throw new Error("Broj dana trial-a mora biti pozitivan.");
  }
  const reason = String(formData.get("reason") ?? "").trim() || null;
  const trialEndsAt = new Date(Date.now() + days * 86_400_000);

  await startTrial(
    organizationId,
    moduleId,
    trialEndsAt,
    { actorUserId: ctx.session.user.id, reason },
  );
  await recordAudit({
    action: "platform.module_trial_started",
    entityType: "OrganizationModule",
    entityId: `${organizationId}:${moduleId}`,
    organizationId,
    actorUserId: ctx.session.user.id,
    metadata: { moduleId, trialEndsAt: trialEndsAt.toISOString(), days, reason },
  });
  await revalidateOrg(organizationId);
}

export async function scheduleActivationAction(formData: FormData): Promise<void> {
  const ctx = await requireSuperAdmin();
  const organizationId = assertOrgId(formData.get("organizationId"));
  const moduleId = assertValidModule(formData.get("moduleId"));
  const date = new Date(String(formData.get("scheduledFor") ?? ""));
  if (Number.isNaN(date.getTime())) throw new Error("Neispravan datum.");
  const reason = String(formData.get("reason") ?? "").trim() || null;

  await scheduleActivation(organizationId, moduleId, date, {
    actorUserId: ctx.session.user.id,
    reason,
  });
  await revalidateOrg(organizationId);
}

export async function scheduleDeactivationAction(formData: FormData): Promise<void> {
  const ctx = await requireSuperAdmin();
  const organizationId = assertOrgId(formData.get("organizationId"));
  const moduleId = assertValidModule(formData.get("moduleId"));
  const date = new Date(String(formData.get("scheduledFor") ?? ""));
  if (Number.isNaN(date.getTime())) throw new Error("Neispravan datum.");
  const reason = String(formData.get("reason") ?? "").trim() || null;

  await scheduleDeactivation(organizationId, moduleId, date, {
    actorUserId: ctx.session.user.id,
    reason,
  });
  await revalidateOrg(organizationId);
}

export async function cancelScheduleAction(formData: FormData): Promise<void> {
  const ctx = await requireSuperAdmin();
  const organizationId = assertOrgId(formData.get("organizationId"));
  const moduleId = assertValidModule(formData.get("moduleId"));
  const reason = String(formData.get("reason") ?? "").trim() || null;

  await cancelSchedule(organizationId, moduleId, {
    actorUserId: ctx.session.user.id,
    reason,
  });
  await revalidateOrg(organizationId);
}
