import "server-only";

import type { ModuleEventKind, ModuleState, PrismaClient } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { prisma as defaultPrisma } from "@/server/db/prisma";
import type {
  EffectiveFeatureResolution,
  EffectiveModuleResolution,
  FeatureId,
  ModuleAuthzMode,
  ModuleId,
} from "@/modules/types";
import { MODULE_IDS } from "@/modules/types";
import { getFeature, getModule, getModules, resolveModuleForPermission } from "@/modules/registry";
import type { PermissionString } from "@/server/permissions/access-control";

type TxClient = Pick<
  PrismaClient,
  | "organizationModule"
  | "organizationModuleEvent"
  | "platformFeatureFlag"
  | "organizationFeatureOverride"
  | "platformSecuritySettings"
>;

interface Options {
  prisma?: TxClient;
}

function db(opts?: Options): TxClient {
  return opts?.prisma ?? defaultPrisma;
}

/**
 * Vrati sve module za organizaciju. Ne čita iz manifesta; samo iz tabele
 * `organization_module`. Core modul se uvek vraća (čak i ako red
 * nedostaje) sa state=ACTIVE. Komercijalni moduli koje organizacija ne
 * poseduje nisu u rezultatu — pozivaoc koristi `resolveEffectiveModuleState`
 * da sazna "šta je ovaj modul za ovu organizaciju" sa fallback-om na
 * INACTIVE.
 */
export async function getOrganizationModules(
  organizationId: string,
  opts?: Options,
): Promise<EffectiveModuleResolution[]> {
  const rows = await db(opts).organizationModule.findMany({
    where: { organizationId },
  });

  const map = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    map.set(row.moduleId, row);
  }

  const results: EffectiveModuleResolution[] = [];
  for (const id of MODULE_IDS) {
    const row = map.get(id) ?? null;
    results.push(buildResolution(id, row, new Date()));
  }
  return results;
}

/**
 * Izračunaj efektivno stanje jednog modula za organizaciju.
 *
 * Pravila:
 *   - Core modul je uvek ACTIVE.
 *   - Ako red ne postoji → INACTIVE (modul nije dat organizaciji).
 *   - TRIAL sa trialEndsAt < now → INACTIVE (trial je istekao).
 *   - SCHEDULED_ACTIVATION sa scheduledFor <= now → ACTIVE.
 *   - SCHEDULED_DEACTIVATION sa scheduledFor <= now → INACTIVE.
 *   - SUSPENDED/INACTIVE → vraćaju se kao takvi.
 *
 * Pipeline pita `active` property da odluči da li propustiti permisiju.
 */
export async function resolveEffectiveModuleState(
  organizationId: string,
  moduleId: ModuleId,
  now: Date = new Date(),
  opts?: Options,
): Promise<EffectiveModuleResolution> {
  if (moduleId === "core") {
    return {
      moduleId,
      state: "ACTIVE",
      active: true,
      grandfathered: false,
    };
  }

  const row = await db(opts).organizationModule.findUnique({
    where: {
      organizationId_moduleId: { organizationId, moduleId },
    },
  });

  return buildResolution(moduleId, row, now);
}

function buildResolution(
  moduleId: ModuleId,
  row: {
    state: ModuleState;
    trialEndsAt: Date | null;
    scheduledFor: Date | null;
    grandfathered: boolean;
  } | null,
  now: Date,
): EffectiveModuleResolution {
  if (moduleId === "core") {
    return {
      moduleId,
      state: "ACTIVE",
      active: true,
      grandfathered: row?.grandfathered ?? false,
    };
  }
  if (!row) {
    return {
      moduleId,
      state: "INACTIVE",
      active: false,
      reason: "no-row",
      grandfathered: false,
    };
  }

  // Trial istekao
  if (row.state === "TRIAL" && row.trialEndsAt && row.trialEndsAt.getTime() <= now.getTime()) {
    return {
      moduleId,
      state: "INACTIVE",
      active: false,
      reason: "trial-expired",
      trialEndsAt: row.trialEndsAt.toISOString(),
      grandfathered: row.grandfathered,
    };
  }

  // Zakazana aktivacija stigla
  if (
    row.state === "SCHEDULED_ACTIVATION" &&
    row.scheduledFor &&
    row.scheduledFor.getTime() <= now.getTime()
  ) {
    return {
      moduleId,
      state: "ACTIVE",
      active: true,
      grandfathered: row.grandfathered,
    };
  }

  // Zakazana deaktivacija stigla
  if (
    row.state === "SCHEDULED_DEACTIVATION" &&
    row.scheduledFor &&
    row.scheduledFor.getTime() <= now.getTime()
  ) {
    return {
      moduleId,
      state: "INACTIVE",
      active: false,
      reason: "scheduled-deactivation",
      scheduledAt: row.scheduledFor.toISOString(),
      grandfathered: row.grandfathered,
    };
  }

  const active = row.state === "ACTIVE" || row.state === "TRIAL";
  return {
    moduleId,
    state: row.state,
    active,
    reason: active ? undefined : row.state.toLowerCase(),
    scheduledAt: row.scheduledFor ? row.scheduledFor.toISOString() : undefined,
    trialEndsAt: row.trialEndsAt ? row.trialEndsAt.toISOString() : undefined,
    grandfathered: row.grandfathered,
  };
}

/**
 * Izračunaj efektivno stanje feature-a za organizaciju.
 *
 * Redosled odluke:
 *   1) Ako roditeljski modul NIJE aktivan → DISABLED (source: module-inactive).
 *   2) Ako postoji per-org override → vrati taj state (source: organization-override).
 *   3) Ako postoji platform flag → vrati taj state (source: platform-flag).
 *   4) Inače vrati `defaultEnabled` iz manifesta.
 */
export async function resolveEffectiveFeatureState(
  organizationId: string,
  featureId: FeatureId,
  opts?: Options,
): Promise<EffectiveFeatureResolution | null> {
  const feature = getFeature(featureId);
  if (!feature) return null;

  // Nađi roditeljski modul.
  let ownerModule: ModuleId | null = null;
  for (const manifest of getModules()) {
    if (manifest.features.some((f) => f.id === featureId)) {
      ownerModule = manifest.id;
      break;
    }
  }
  if (!ownerModule) return null;

  const resolution = await resolveEffectiveModuleState(
    organizationId,
    ownerModule,
    new Date(),
    opts,
  );
  if (!resolution.active) {
    return {
      featureId,
      moduleId: ownerModule,
      state: "DISABLED",
      source: "module-inactive",
      grandfathered: false,
    };
  }

  const override = await db(opts).organizationFeatureOverride.findUnique({
    where: {
      organizationId_featureId: { organizationId, featureId },
    },
  });
  if (override) {
    return {
      featureId,
      moduleId: ownerModule,
      state: override.state,
      source: "organization-override",
      grandfathered: override.grandfathered,
    };
  }

  const flag = await db(opts).platformFeatureFlag.findUnique({
    where: { featureId },
  });
  if (flag) {
    return {
      featureId,
      moduleId: ownerModule,
      state: flag.enabled ? "ENABLED" : "DISABLED",
      source: "platform-flag",
      grandfathered: false,
    };
  }

  return {
    featureId,
    moduleId: ownerModule,
    state: feature.defaultEnabled ? "ENABLED" : "DISABLED",
    source: feature.defaultEnabled ? "default-enabled" : "default-disabled",
    grandfathered: false,
  };
}

/**
 * Pronađi modul i prvi relevantan feature koji "čuvaju" permisiju. Koristi
 * ga pipeline u `requirePermission` (Faza 3).
 */
export function findModuleAndFeatureForPermission(
  permission: PermissionString,
): { moduleId: ModuleId; featureId: FeatureId } | null {
  const moduleId = resolveModuleForPermission(permission);
  if (!moduleId) return null;
  const manifest = getModule(moduleId);
  const feature = manifest.features.find((f) => f.permissions.includes(permission));
  return feature ? { moduleId, featureId: feature.id } : null;
}

// ---------------------------------------------------------------------------
// Mutacije — svaka upisuje red u organization_module_event
// ---------------------------------------------------------------------------

interface MutationContext {
  actorUserId: string | null;
  reason?: string | null;
  metadata?: Record<string, unknown>;
}

async function recordEvent(
  tx: TxClient,
  args: {
    organizationId: string;
    moduleId: ModuleId;
    kind: ModuleEventKind;
    previousState: ModuleState | null;
    newState: ModuleState | null;
    effectiveAt?: Date | null;
    reason?: string | null;
    actorUserId: string | null;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  await tx.organizationModuleEvent.create({
    data: {
      organizationId: args.organizationId,
      moduleId: args.moduleId,
      kind: args.kind,
      previousState: args.previousState ?? null,
      newState: args.newState ?? null,
      effectiveAt: args.effectiveAt ?? null,
      reason: args.reason ?? null,
      actorUserId: args.actorUserId ?? null,
      metadata: (args.metadata ?? {}) as Prisma.InputJsonValue,
    },
  });
}

async function upsertModuleRow(
  tx: TxClient,
  organizationId: string,
  moduleId: ModuleId,
  patch: {
    state: ModuleState;
    trialEndsAt?: Date | null;
    scheduledFor?: Date | null;
    activatedAt?: Date | null;
    activatedByUserId?: string | null;
    deactivatedAt?: Date | null;
    deactivatedByUserId?: string | null;
    suspendedReason?: string | null;
    notes?: string | null;
    grandfathered?: boolean;
  },
): Promise<{ previousState: ModuleState | null }> {
  const existing = await tx.organizationModule.findUnique({
    where: { organizationId_moduleId: { organizationId, moduleId } },
    select: { state: true, version: true },
  });
  const previousState = existing?.state ?? null;

  if (existing) {
    await tx.organizationModule.update({
      where: { organizationId_moduleId: { organizationId, moduleId } },
      data: {
        ...patch,
        version: { increment: 1 },
      },
    });
  } else {
    await tx.organizationModule.create({
      data: {
        organizationId,
        moduleId,
        state: patch.state,
        trialEndsAt: patch.trialEndsAt ?? null,
        scheduledFor: patch.scheduledFor ?? null,
        activatedAt: patch.activatedAt ?? null,
        activatedByUserId: patch.activatedByUserId ?? null,
        deactivatedAt: patch.deactivatedAt ?? null,
        deactivatedByUserId: patch.deactivatedByUserId ?? null,
        suspendedReason: patch.suspendedReason ?? null,
        notes: patch.notes ?? null,
        grandfathered: patch.grandfathered ?? false,
      },
    });
  }

  return { previousState };
}

function assertNotCore(moduleId: ModuleId): void {
  if (moduleId === "core") {
    throw new Error("Core modul ne može da se aktivira/deaktivira — uvek je ACTIVE.");
  }
}

export async function activateModule(
  organizationId: string,
  moduleId: ModuleId,
  ctx: MutationContext,
  opts?: Options,
): Promise<void> {
  assertNotCore(moduleId);
  const tx = db(opts);
  const now = new Date();

  const { previousState } = await upsertModuleRow(tx, organizationId, moduleId, {
    state: "ACTIVE",
    activatedAt: now,
    activatedByUserId: ctx.actorUserId,
    deactivatedAt: null,
    deactivatedByUserId: null,
    suspendedReason: null,
    scheduledFor: null,
    trialEndsAt: null,
  });

  await recordEvent(tx, {
    organizationId,
    moduleId,
    kind: "ACTIVATED",
    previousState,
    newState: "ACTIVE",
    reason: ctx.reason ?? null,
    actorUserId: ctx.actorUserId,
    metadata: ctx.metadata,
  });
}

export async function deactivateModule(
  organizationId: string,
  moduleId: ModuleId,
  ctx: MutationContext,
  opts?: Options,
): Promise<void> {
  assertNotCore(moduleId);
  const tx = db(opts);
  const now = new Date();

  const { previousState } = await upsertModuleRow(tx, organizationId, moduleId, {
    state: "INACTIVE",
    deactivatedAt: now,
    deactivatedByUserId: ctx.actorUserId,
    scheduledFor: null,
    trialEndsAt: null,
  });

  await recordEvent(tx, {
    organizationId,
    moduleId,
    kind: "DEACTIVATED",
    previousState,
    newState: "INACTIVE",
    reason: ctx.reason ?? null,
    actorUserId: ctx.actorUserId,
    metadata: ctx.metadata,
  });
}

export async function suspendModule(
  organizationId: string,
  moduleId: ModuleId,
  ctx: MutationContext & { suspendedReason: string },
  opts?: Options,
): Promise<void> {
  assertNotCore(moduleId);
  const tx = db(opts);

  const { previousState } = await upsertModuleRow(tx, organizationId, moduleId, {
    state: "SUSPENDED",
    suspendedReason: ctx.suspendedReason,
  });

  await recordEvent(tx, {
    organizationId,
    moduleId,
    kind: "SUSPENDED",
    previousState,
    newState: "SUSPENDED",
    reason: ctx.reason ?? null,
    actorUserId: ctx.actorUserId,
    metadata: { ...ctx.metadata, suspendedReason: ctx.suspendedReason },
  });
}

export async function unsuspendModule(
  organizationId: string,
  moduleId: ModuleId,
  ctx: MutationContext,
  opts?: Options,
): Promise<void> {
  assertNotCore(moduleId);
  const tx = db(opts);

  const { previousState } = await upsertModuleRow(tx, organizationId, moduleId, {
    state: "ACTIVE",
    suspendedReason: null,
  });

  await recordEvent(tx, {
    organizationId,
    moduleId,
    kind: "UNSUSPENDED",
    previousState,
    newState: "ACTIVE",
    reason: ctx.reason ?? null,
    actorUserId: ctx.actorUserId,
    metadata: ctx.metadata,
  });
}

export async function startTrial(
  organizationId: string,
  moduleId: ModuleId,
  trialEndsAt: Date,
  ctx: MutationContext,
  opts?: Options,
): Promise<void> {
  assertNotCore(moduleId);
  const tx = db(opts);
  const now = new Date();
  if (trialEndsAt.getTime() <= now.getTime()) {
    throw new Error("Trial mora da ističe u budućnosti.");
  }

  const { previousState } = await upsertModuleRow(tx, organizationId, moduleId, {
    state: "TRIAL",
    trialEndsAt,
    activatedAt: now,
    activatedByUserId: ctx.actorUserId,
    scheduledFor: null,
  });

  await recordEvent(tx, {
    organizationId,
    moduleId,
    kind: "TRIAL_STARTED",
    previousState,
    newState: "TRIAL",
    effectiveAt: trialEndsAt,
    reason: ctx.reason ?? null,
    actorUserId: ctx.actorUserId,
    metadata: ctx.metadata,
  });
}

export async function scheduleActivation(
  organizationId: string,
  moduleId: ModuleId,
  scheduledFor: Date,
  ctx: MutationContext,
  opts?: Options,
): Promise<void> {
  assertNotCore(moduleId);
  const tx = db(opts);
  const now = new Date();
  if (scheduledFor.getTime() <= now.getTime()) {
    throw new Error("Zakazana aktivacija mora biti u budućnosti.");
  }

  const { previousState } = await upsertModuleRow(tx, organizationId, moduleId, {
    state: "SCHEDULED_ACTIVATION",
    scheduledFor,
  });

  await recordEvent(tx, {
    organizationId,
    moduleId,
    kind: "SCHEDULED",
    previousState,
    newState: "SCHEDULED_ACTIVATION",
    effectiveAt: scheduledFor,
    reason: ctx.reason ?? null,
    actorUserId: ctx.actorUserId,
    metadata: ctx.metadata,
  });
}

export async function scheduleDeactivation(
  organizationId: string,
  moduleId: ModuleId,
  scheduledFor: Date,
  ctx: MutationContext,
  opts?: Options,
): Promise<void> {
  assertNotCore(moduleId);
  const tx = db(opts);
  const now = new Date();
  if (scheduledFor.getTime() <= now.getTime()) {
    throw new Error("Zakazana deaktivacija mora biti u budućnosti.");
  }

  const { previousState } = await upsertModuleRow(tx, organizationId, moduleId, {
    state: "SCHEDULED_DEACTIVATION",
    scheduledFor,
  });

  await recordEvent(tx, {
    organizationId,
    moduleId,
    kind: "SCHEDULED",
    previousState,
    newState: "SCHEDULED_DEACTIVATION",
    effectiveAt: scheduledFor,
    reason: ctx.reason ?? null,
    actorUserId: ctx.actorUserId,
    metadata: ctx.metadata,
  });
}

export async function cancelSchedule(
  organizationId: string,
  moduleId: ModuleId,
  ctx: MutationContext,
  opts?: Options,
): Promise<void> {
  assertNotCore(moduleId);
  const tx = db(opts);

  const existing = await tx.organizationModule.findUnique({
    where: { organizationId_moduleId: { organizationId, moduleId } },
    select: { state: true },
  });
  if (!existing) return;
  const prev = existing.state;

  // Vratiti se na smisleno prethodno stanje:
  //   - sa SCHEDULED_ACTIVATION → INACTIVE (nije još prebačen)
  //   - sa SCHEDULED_DEACTIVATION → ACTIVE (otkaz gašenja)
  const nextState: ModuleState =
    prev === "SCHEDULED_ACTIVATION"
      ? "INACTIVE"
      : prev === "SCHEDULED_DEACTIVATION"
        ? "ACTIVE"
        : prev;

  await tx.organizationModule.update({
    where: { organizationId_moduleId: { organizationId, moduleId } },
    data: {
      state: nextState,
      scheduledFor: null,
      version: { increment: 1 },
    },
  });

  await recordEvent(tx, {
    organizationId,
    moduleId,
    kind: "SCHEDULE_CANCELED",
    previousState: prev,
    newState: nextState,
    reason: ctx.reason ?? null,
    actorUserId: ctx.actorUserId,
    metadata: ctx.metadata,
  });
}

// ---------------------------------------------------------------------------
// Platform settings
// ---------------------------------------------------------------------------

const SETTINGS_ID = "singleton";

export async function getPlatformSecuritySettings(opts?: Options): Promise<{
  twoFactorRequired: boolean;
  moduleAuthzMode: ModuleAuthzMode;
}> {
  const row = await db(opts).platformSecuritySettings.findUnique({
    where: { id: SETTINGS_ID },
  });
  if (!row) {
    return {
      twoFactorRequired: false,
      moduleAuthzMode: "shadow",
    };
  }
  const mode = normalizeAuthzMode(row.moduleAuthzMode);
  return {
    twoFactorRequired: row.twoFactorRequired,
    moduleAuthzMode: mode,
  };
}

function normalizeAuthzMode(value: string | null | undefined): ModuleAuthzMode {
  if (value === "off" || value === "enforce") return value;
  return "shadow";
}

export async function setModuleAuthzMode(
  mode: ModuleAuthzMode,
  actorUserId: string | null,
  opts?: Options,
): Promise<void> {
  await db(opts).platformSecuritySettings.upsert({
    where: { id: SETTINGS_ID },
    update: { moduleAuthzMode: mode, updatedByUserId: actorUserId },
    create: {
      id: SETTINGS_ID,
      twoFactorRequired: false,
      moduleAuthzMode: mode,
      updatedByUserId: actorUserId,
    },
  });
}
