"use server";

import { revalidatePath } from "next/cache";

import { prisma } from "@/server/db/prisma";
import { requireSuperAdmin } from "@/server/permissions/require";
import { recordAudit } from "@/server/audit/audit";
import { getFeature } from "@/modules/registry";

function assertOrgId(input: FormDataEntryValue | null): string {
  const value = String(input ?? "").trim();
  if (!value) throw new Error("organizationId je obavezan.");
  return value;
}

function assertFeatureId(input: FormDataEntryValue | null): string {
  const value = String(input ?? "").trim();
  if (!value) throw new Error("featureId je obavezan.");
  if (!getFeature(value)) throw new Error(`Nepoznat feature: ${value}`);
  return value;
}

async function revalidateOrg(organizationId: string): Promise<void> {
  revalidatePath(`/administracija/organizacije/${organizationId}/funkcionalnosti`);
  revalidatePath(`/administracija/organizacije/${organizationId}/aktivnost`);
}

export async function setFeatureOverrideAction(formData: FormData): Promise<void> {
  const ctx = await requireSuperAdmin();
  const organizationId = assertOrgId(formData.get("organizationId"));
  const featureId = assertFeatureId(formData.get("featureId"));
  const stateRaw = String(formData.get("state") ?? "").toUpperCase();
  if (stateRaw !== "ENABLED" && stateRaw !== "DISABLED") {
    throw new Error("state mora biti ENABLED ili DISABLED.");
  }
  const reason = String(formData.get("reason") ?? "").trim() || null;

  await prisma.organizationFeatureOverride.upsert({
    where: { organizationId_featureId: { organizationId, featureId } },
    update: { state: stateRaw, reason, setByUserId: ctx.session.user.id },
    create: {
      organizationId,
      featureId,
      state: stateRaw,
      reason,
      setByUserId: ctx.session.user.id,
    },
  });
  await recordAudit({
    action: "platform.feature_override_set",
    entityType: "OrganizationFeatureOverride",
    entityId: `${organizationId}:${featureId}`,
    organizationId,
    actorUserId: ctx.session.user.id,
    metadata: { featureId, state: stateRaw, reason },
  });
  await revalidateOrg(organizationId);
}

export async function clearFeatureOverrideAction(formData: FormData): Promise<void> {
  const ctx = await requireSuperAdmin();
  const organizationId = assertOrgId(formData.get("organizationId"));
  const featureId = assertFeatureId(formData.get("featureId"));

  await prisma.organizationFeatureOverride.deleteMany({
    where: { organizationId, featureId },
  });
  await recordAudit({
    action: "platform.feature_override_cleared",
    entityType: "OrganizationFeatureOverride",
    entityId: `${organizationId}:${featureId}`,
    organizationId,
    actorUserId: ctx.session.user.id,
    metadata: { featureId },
  });
  await revalidateOrg(organizationId);
}
