import { headers } from "next/headers";
import { auth } from "@/server/auth/auth";
import { prisma } from "@/server/db/prisma";
import {
  getTwoFactorRequired,
  userHasTwoFactor,
} from "@/server/services/security/two-factor-policy";
import type { OrganizationRole, PlatformRole } from "@/server/permissions/roles";
import { isBeforeActivation } from "@/lib/billing/activation";
import {
  expiryReasonForSubscription,
  syncExpiredAccess,
} from "@/server/services/subscriptions/expire.service";

/**
 * Session utilities used by the API layer and server components.
 *
 * IMPORTANT: never accept an `organizationId` blindly from the client.
 * The only source of truth for "which organization is the caller acting
 * in" is the Better Auth session's `activeOrganizationId` (managed via
 * `authClient.organization.setActive`), cross-checked against the
 * `member` table.
 */

export type AppSession = NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>;

export type OrganizationStatusValue = "TRIAL" | "ACTIVE" | "RESTRICTED" | "SUSPENDED" | "CLOSED";

export interface ActiveOrganizationContext {
  organizationId: string;
  organizationRole: OrganizationRole;
  organizationName: string;
  organizationType: "INVESTOR" | "AGENCY" | "MANAGER" | null;
  organizationStatus: OrganizationStatusValue | null;
  /** Members have no access until this instant. Super-admin is exempt. */
  activationPending: boolean;
  activatesAt: string | null;
}

export async function getSession(): Promise<AppSession | null> {
  const hdrs = await headers();
  const session = await auth.api.getSession({ headers: hdrs });
  return session as AppSession | null;
}

export async function requireSession(): Promise<AppSession> {
  const s = await getSession();
  if (!s) {
    throw new AuthError("UNAUTHENTICATED", "Neophodna je prijava.");
  }

  // Bezbednosna ispravka C4 (audit nalaz): aplikativna deaktivacija
  // korisnika (`User.deactivatedAt`) mora da gasi sesiju, a ne samo da
  // skida članstva. Ako je korisnik deaktiviran ili ban-ovan kroz
  // Better Auth, odmah bacamo auth gresku.
  const userRow = await prisma.user.findUnique({
    where: { id: s.user.id },
    select: {
      deactivatedAt: true,
      banned: true,
      banExpires: true,
    },
  });
  if (userRow) {
    const isBanActive =
      userRow.banned === true &&
      (!userRow.banExpires || userRow.banExpires.getTime() > Date.now());
    if (userRow.deactivatedAt || isBanActive) {
      throw new AuthError(
        "USER_DEACTIVATED",
        "Vaš nalog je deaktiviran. Kontaktirajte administratora organizacije.",
      );
    }
  }

  const impersonatedBy = (s.session as { impersonatedBy?: string | null }).impersonatedBy;
  if (!impersonatedBy && (await getTwoFactorRequired())) {
    const enrolled = await userHasTwoFactor(s.user.id);
    if (!enrolled) {
      throw new AuthError(
        "TWO_FACTOR_SETUP_REQUIRED",
        "Dvofaktorska prijava je obavezna. Podesite je pre nastavka.",
      );
    }
  }
  return s;
}

export function getPlatformRole(session: AppSession): PlatformRole | null {
  const role = (session.user as { role?: string | null } | null)?.role;
  if (!role) return null;
  return role === "SUPER_ADMIN" ? "SUPER_ADMIN" : null;
}

export function isSuperAdmin(session: AppSession): boolean {
  return getPlatformRole(session) === "SUPER_ADMIN";
}

/**
 * Resolve the active organization strictly from the session, then verify
 * that the user is actually a member of that organization at the moment.
 *
 * Returns `null` when the session has no active organization set (e.g. a
 * SUPER_ADMIN operating outside of any tenant). Throws when the session
 * claims an organization that the user is not a valid member of.
 */
export async function getActiveOrganization(
  session: AppSession,
): Promise<ActiveOrganizationContext | null> {
  let activeOrgId = (session.session as { activeOrganizationId?: string | null })
    .activeOrganizationId;

  // Better Auth caches the session in an encrypted cookie for a short TTL.
  // If the caller was issued a session cookie BEFORE `activeOrganizationId`
  // was populated (e.g. before we added the session-create hook), the cached
  // cookie still says `null` even though the DB row now has a value.
  //
  // Recovering from the DB here means the user doesn't have to sign out and
  // back in again to see their tenant nav after a code change.
  if (!activeOrgId) {
    const dbSession = await prisma.session.findFirst({
      where: { userId: session.user.id },
      orderBy: { createdAt: "desc" },
      select: { activeOrganizationId: true },
    });
    activeOrgId = dbSession?.activeOrganizationId ?? null;
  }

  // Final fallback: if the user has a single membership and no active org
  // was set anywhere yet, pick that one. This ensures newly-invited users
  // don't get stuck on the empty state.
  if (!activeOrgId) {
    const member = await prisma.member.findFirst({
      where: { userId: session.user.id },
      orderBy: { createdAt: "asc" },
      select: { organizationId: true },
    });
    activeOrgId = member?.organizationId ?? null;
  }

  if (!activeOrgId) return null;

  const membership = await prisma.member.findFirst({
    where: {
      organizationId: activeOrgId,
      userId: session.user.id,
    },
    include: {
      organization: {
        include: {
          profile: true,
          subscription: {
            select: {
              status: true,
              trialStartsAt: true,
              trialEndsAt: true,
              endsAt: true,
              currentPeriodEnd: true,
            },
          },
        },
      },
    },
  });

  if (!membership) {
    throw new AuthError("ORGANIZATION_ACCESS_DENIED", "Nemate pristup toj organizaciji.");
  }

  let status = (membership.organization.profile?.status ?? null) as OrganizationStatusValue | null;

  const sub = membership.organization.subscription;
  const orgType = membership.organization.profile?.type;
  // Agencije koriste connection-based pristup - nema klasičnog trial/expiry.
  // Investitori i upravnici imaju pretplate; status se sinhronizuje iz
  // `syncExpiredAccess` kad trial / plaćeni period istekne.
  if (orgType === "AGENCY") {
    const synced = await syncExpiredAccess(membership.organizationId).catch(() => status);
    status = synced ?? status;
  } else if (sub && expiryReasonForSubscription(sub, new Date())) {
    const synced = await syncExpiredAccess(membership.organizationId).catch(
      () => "RESTRICTED" as const,
    );
    status = synced ?? "RESTRICTED";
  }

  if (status === "SUSPENDED" || status === "CLOSED") {
    throw new AuthError(
      "ORGANIZATION_SUSPENDED",
      "Organizacija je trenutno suspendovana ili zatvorena.",
    );
  }
  // `RESTRICTED` is NOT thrown here - the caller still needs access to the
  // billing UI (to pay the outstanding invoice). Enforcement lives in
  // `requirePermission` against `GlobalBillingSettings.restrictedModeAllowedPermissions`.

  return {
    organizationId: membership.organizationId,
    organizationRole: membership.role as OrganizationRole,
    organizationName: membership.organization.name,
    organizationType: membership.organization.profile?.type ?? null,
    organizationStatus: status,
    // Agencija nema aktivaciju; investitori i upravnici imaju trialStartsAt.
    activationPending: orgType !== "AGENCY" && isBeforeActivation(sub?.trialStartsAt),
    activatesAt: sub?.trialStartsAt?.toISOString() ?? null,
  };
}

export async function requireActiveOrganization(
  session: AppSession,
): Promise<ActiveOrganizationContext> {
  const ctx = await getActiveOrganization(session);
  if (!ctx) {
    throw new AuthError("NO_ACTIVE_ORGANIZATION", "Molimo izaberite aktivnu organizaciju.");
  }
  return ctx;
}

/**
 * Convenience: request session + active org in one call.
 */
export async function requireSessionAndOrg(): Promise<{
  session: AppSession;
  org: ActiveOrganizationContext;
}> {
  const session = await requireSession();
  const org = await requireActiveOrganization(session);
  return { session, org };
}

// -----------------------------------------------------------------------------
// AuthError - typed error thrown by auth/authorization helpers.
// -----------------------------------------------------------------------------

export type AuthErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "ORGANIZATION_ACCESS_DENIED"
  | "ORGANIZATION_SUSPENDED"
  | "ORGANIZATION_NOT_ACTIVE"
  | "ORGANIZATION_RESTRICTED"
  | "NO_ACTIVE_ORGANIZATION"
  | "PLATFORM_ADMIN_REQUIRED"
  | "TWO_FACTOR_SETUP_REQUIRED"
  // Modularna platforma (Faza 3):
  | "MODULE_INACTIVE"
  | "FEATURE_DISABLED"
  // Bezbednosna ispravka (Faza 3, C4):
  | "USER_DEACTIVATED"
  // Opšte greške servisnih slojeva (Faza 6):
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "CONFLICT";

export class AuthError extends Error {
  readonly code: AuthErrorCode;
  constructor(code: AuthErrorCode, message: string) {
    super(message);
    this.name = "AuthError";
    this.code = code;
  }
}
