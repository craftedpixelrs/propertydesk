import "server-only";

import type { SaaSPlan } from "@prisma/client";

/**
 * Faza 9 — jedno mesto odakle svi servisi čitaju limite i feature flag-ove
 * iz plana. Umesto hardkodovanja `plan.code === "growth"`, zovi
 * `planHasFeature(plan, "whiteLabel")` i `getPlanLimit(plan, "projects")`.
 *
 * Plan je podatak: Super Admin uređuje `SaaSPlan.features` kao JSON. Ovaj
 * modul garantuje sigurno čitanje bez bacanja grešaka na loš oblik.
 */

/**
 * Poznate feature-šifre. Lista raste zajedno sa modulima i proizvodnim
 * pravilima; dodavanje ovde dokumentuje da je šifra podržana.
 */
export const KNOWN_PLAN_FEATURES = [
  // Marketing/brendiranje
  "whiteLabel",
  "customDomain",
  "removeBranding",
  // Automatizacije
  "automationRules",
  "scheduledReports",
  // Integracije
  "apiAccess",
  "webhooks",
  // Compliance
  "auditLogRetentionYears",
  "backupExport",
] as const;

export type PlanFeatureKey = (typeof KNOWN_PLAN_FEATURES)[number];

/**
 * Standardni ključevi limita. Mogu se prikazati i u `SaaSPlan.features.limits`
 * (dinamički), ali ovi su "prvorazredni" u schema kolonama.
 */
export const KNOWN_PLAN_LIMITS = [
  "projects",
  "units",
  "members",
  "agencies",
  "managedBuildings",
  "managedUnits",
  // Faza 7 / 9 — proizvoljni modulski limiti žive u features.limits.*
  "budgets",
  "outgoingInvoices",
  "loans",
  "customFieldsPerEntity",
  "automationRules",
  "integrationHandlers",
] as const;

export type PlanLimitKey = (typeof KNOWN_PLAN_LIMITS)[number];

export type PlanFeatureValue = boolean | number | string | null;

type PlanLike = Pick<
  SaaSPlan,
  | "features"
  | "maxActiveProjects"
  | "maxUnits"
  | "maxMembers"
  | "maxAgencyConnections"
  | "maxManagedBuildings"
  | "maxManagedUnits"
>;

/**
 * Da li plan nudi zadati feature? Vraća:
 *   - `true` za `{ featureKey: true }` ili `{ featureKey: <truthy> }`.
 *   - `false` za sve ostalo (uključujući nedostajući, null, prazna vrednost).
 *
 * Nikad ne baca na loš oblik `features` kolone.
 */
export function planHasFeature(
  plan: PlanLike | null | undefined,
  featureKey: PlanFeatureKey | string,
): boolean {
  const value = readFeature(plan, featureKey);
  return value === true || value === "true" || (typeof value === "number" && value > 0);
}

/**
 * Pročitaj proizvoljnu vrednost feature flaga (npr. `auditLogRetentionYears = 7`).
 */
export function getPlanFeatureValue(
  plan: PlanLike | null | undefined,
  featureKey: PlanFeatureKey | string,
): PlanFeatureValue {
  return readFeature(plan, featureKey);
}

/**
 * Pročitaj numerički limit za resurs. Prvo gleda `plan.max*` kolonu (ako
 * postoji za prvorazredne limite), potom `plan.features.limits.<key>`.
 * `null` znači neograničeno (ili plan nije dodeljen).
 */
export function getPlanLimit(
  plan: PlanLike | null | undefined,
  limitKey: PlanLimitKey | string,
): number | null {
  if (!plan) return null;

  // Prvo prvorazredne kolone.
  switch (limitKey) {
    case "projects":
      return plan.maxActiveProjects ?? readLimitFromFeatures(plan, "projects");
    case "units":
      return plan.maxUnits ?? readLimitFromFeatures(plan, "units");
    case "members":
      return plan.maxMembers ?? readLimitFromFeatures(plan, "members");
    case "agencies":
      return plan.maxAgencyConnections ?? readLimitFromFeatures(plan, "agencies");
    case "managedBuildings":
      return plan.maxManagedBuildings ?? readLimitFromFeatures(plan, "managedBuildings");
    case "managedUnits":
      return plan.maxManagedUnits ?? readLimitFromFeatures(plan, "managedUnits");
    default:
      return readLimitFromFeatures(plan, limitKey);
  }
}

function readFeature(
  plan: PlanLike | null | undefined,
  key: string,
): PlanFeatureValue {
  if (!plan || !plan.features || typeof plan.features !== "object") return null;
  const features = plan.features as Record<string, unknown>;
  const raw = features[key];
  if (raw === undefined || raw === null) return null;
  if (typeof raw === "boolean" || typeof raw === "string" || typeof raw === "number") {
    return raw;
  }
  // Obično se desi kad je vrednost objekat (npr. { limits: {...} }) — tretira se
  // kao "istina" ali bez vrednosti.
  return true;
}

function readLimitFromFeatures(
  plan: PlanLike,
  key: string,
): number | null {
  if (!plan.features || typeof plan.features !== "object") return null;
  const features = plan.features as Record<string, unknown>;
  const limits = features.limits;
  if (!limits || typeof limits !== "object") return null;
  const raw = (limits as Record<string, unknown>)[key];
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) return raw;
  if (typeof raw === "string") {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return null;
}
