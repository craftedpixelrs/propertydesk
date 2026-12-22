import "server-only";
import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";
import { getPlanLimit } from "@/server/services/plans/plan-features";

/**
 * Plan-based quota enforcement.
 *
 * An organization has one `OrganizationSubscription` pointing at a `SaaSPlan`.
 * The plan carries numeric caps (maxActiveProjects, maxUnits, maxMembers,
 * maxAgencyConnections, maxManagedBuildings, maxManagedUnits). Any of those
 * may be `null` meaning "unlimited".
 *
 * Every service that creates a limited entity must call
 * `assertQuota(organizationId, "projects" | "units" | "members" | "agencies" |
 *   "managedBuildings" | "managedUnits")`
 * before persisting. When the quota is exceeded, a domain `QUOTA_EXCEEDED`
 * error is raised with a Serbian message.
 *
 * Faza 9 — dodati su proizvoljni modulski limiti kroz `assertLimit` fasadu:
 * plan može u `features.limits.<key>` definisati npr. `budgets: 5`,
 * `outgoingInvoices: 100`. `assertLimit` radi za bilo koji `key`, dok
 * `assertQuota` koristi `usage[resource]` koji servis izračuna.
 */

export type QuotaResource =
  | "projects"
  | "units"
  | "members"
  | "agencies"
  // Faza 11 - upravnici zgrada
  | "managedBuildings"
  | "managedUnits";

export interface QuotaSnapshot {
  plan: {
    code: string;
    name: string;
  } | null;
  limits: Record<QuotaResource, number | null>;
  usage: Record<QuotaResource, number>;
}

export async function loadQuotaSnapshot(organizationId: string): Promise<QuotaSnapshot> {
  const [
    subscription,
    projectsCount,
    unitsCount,
    membersCount,
    agenciesCount,
    managedBuildingsCount,
    managedUnitsCount,
  ] = await Promise.all([
    prisma.organizationSubscription.findUnique({
      where: { organizationId },
      include: { plan: true },
    }),
    prisma.project.count({
      where: { organizationId, archivedAt: null },
    }),
    prisma.unit.count({ where: { organizationId, archivedAt: null } }),
    prisma.member.count({ where: { organizationId } }),
    prisma.agencyConnection.count({
      where: {
        OR: [{ investorOrganizationId: organizationId }, { agencyOrganizationId: organizationId }],
        status: { in: ["INVITED", "ACTIVE"] },
      },
    }),
    prisma.managedBuilding.count({ where: { organizationId, archivedAt: null } }),
    prisma.managedUnit.count({ where: { organizationId, archivedAt: null } }),
  ]);

  const plan = subscription?.plan ?? null;

  return {
    plan: plan ? { code: plan.code, name: plan.name } : null,
    limits: {
      projects: getPlanLimit(plan, "projects"),
      units: getPlanLimit(plan, "units"),
      members: getPlanLimit(plan, "members"),
      agencies: getPlanLimit(plan, "agencies"),
      managedBuildings: getPlanLimit(plan, "managedBuildings"),
      managedUnits: getPlanLimit(plan, "managedUnits"),
    },
    usage: {
      projects: projectsCount,
      units: unitsCount,
      members: membersCount,
      agencies: agenciesCount,
      managedBuildings: managedBuildingsCount,
      managedUnits: managedUnitsCount,
    },
  };
}

const RESOURCE_LABELS: Record<QuotaResource, string> = {
  projects: "aktivnih projekata",
  units: "jedinica",
  members: "korisnika",
  agencies: "agencijskih konekcija",
  managedBuildings: "zgrada u upravljanju",
  managedUnits: "posebnih delova u upravljanju",
};

export async function assertQuota(
  organizationId: string,
  resource: QuotaResource,
  extra = 1,
): Promise<void> {
  const snapshot = await loadQuotaSnapshot(organizationId);
  const limit = snapshot.limits[resource];
  const used = snapshot.usage[resource];
  if (limit == null) return;
  if (used + extra > limit) {
    throw DomainErrors.quotaExceeded(
      `Dostigli ste ograničenje plana (${limit} ${RESOURCE_LABELS[resource]}). Kontaktirajte administratora za nadogradnju.`,
    );
  }
}

/**
 * Generička verzija `assertQuota` koja radi za bilo koji limit ključ.
 * Servis sam računa trenutno `currentUsage` — korisno za modulske resurse
 * koji nisu u `QuotaSnapshot` (npr. broj aktivnih budžeta po projektu).
 *
 * Primer:
 *
 * ```ts
 * const activeBudgets = await prisma.projectBudget.count({
 *   where: { organizationId, status: "ACTIVE" },
 * });
 * await assertLimit({
 *   organizationId,
 *   limitKey: "budgets",
 *   currentUsage: activeBudgets,
 *   label: "aktivnih budžeta",
 * });
 * ```
 */
export async function assertLimit(args: {
  organizationId: string;
  limitKey: string;
  currentUsage: number;
  extra?: number;
  label?: string;
}): Promise<void> {
  const extra = args.extra ?? 1;
  const subscription = await prisma.organizationSubscription.findUnique({
    where: { organizationId: args.organizationId },
    include: { plan: true },
  });
  const plan = subscription?.plan ?? null;
  const limit = getPlanLimit(plan, args.limitKey);
  if (limit == null) return;
  if (args.currentUsage + extra > limit) {
    const label = args.label ?? args.limitKey;
    throw DomainErrors.quotaExceeded(
      `Dostigli ste ograničenje plana (${limit} ${label}). Kontaktirajte administratora za nadogradnju.`,
    );
  }
}
