import {
  AuthError,
  getActiveOrganization,
  isSuperAdmin,
  requireSession,
  type ActiveOrganizationContext,
  type AppSession,
} from "@/server/auth/session";
import { organizationRoles, type OrganizationRole } from "@/server/permissions/roles";
import { type PermissionString } from "@/server/permissions/access-control";
import { checkPermissionForRole } from "@/server/services/permissions/role-overrides.service";
import {
  isAgencyOrgSetupComplete,
  isInvestorOrgSetupComplete,
  isManagerOrgSetupComplete,
} from "@/server/services/organization-admin.service";
import { getRestrictedModeAllowlist } from "@/server/permissions/restricted-mode";
import {
  findModuleAndFeatureForPermission,
  getPlatformSecuritySettings,
  resolveEffectiveFeatureState,
  resolveEffectiveModuleState,
} from "@/server/services/modules/module-state.service";
import { prisma } from "@/server/db/prisma";
import { logger } from "@/server/logger";

/**
 * Deny-by-default authorization primitives.
 *
 * These helpers are the ONLY place in the codebase that decides whether an
 * action is allowed. Route handlers and services must call one of them
 * before performing any tenant-owned read or mutation. Never inspect
 * `member.role` or `user.role` directly outside this module.
 */

export interface AuthorizedContext {
  session: AppSession;
  organization: ActiveOrganizationContext;
  isSuperAdmin: boolean;
}

export interface PlatformAuthorizedContext {
  session: AppSession;
  isSuperAdmin: true;
}

async function checkOrgRolePermission(
  role: OrganizationRole,
  permission: PermissionString,
): Promise<boolean> {
  if (!(role in organizationRoles)) return false;
  // Consult the override layer first - a SUPER_ADMIN may have granted or
  // revoked this specific `(role, permission)` pair via
  // `/administracija/role`. When no override row exists, the check falls
  // through to the compile-time default declared in `roles.ts`.
  return checkPermissionForRole(role, permission);
}

async function checkPlatformRolePermission(permission: PermissionString): Promise<boolean> {
  // Platform permissions live on the SUPER_ADMIN role. We reuse the
  // override-aware checker so an operator could, in theory, narrow one of
  // the platform grants (though `setRolePermission` refuses to strip
  // `platform.*` from SUPER_ADMIN to keep the console reachable).
  return checkPermissionForRole("SUPER_ADMIN", permission);
}

/**
 * Require a given permission for the caller in their currently active
 * organization. Grants access when either:
 *   - the caller is a SUPER_ADMIN (org context still resolved for scoping), or
 *   - the caller's organization role permits the requested permission.
 *
 * Always throws `AuthError("FORBIDDEN")` on denial.
 */
export async function requirePermission(permission: PermissionString): Promise<AuthorizedContext> {
  const session = await requireSession();
  const superAdmin = isSuperAdmin(session);

  const org = await getActiveOrganization(session);
  if (!org) {
    throw new AuthError("NO_ACTIVE_ORGANIZATION", "Molimo izaberite aktivnu organizaciju.");
  }

  // Before the activation date the tenant is off entirely. Billing and
  // export stay closed too. SUPER_ADMIN can still prepare the account.
  if (org.activationPending && !superAdmin) {
    throw new AuthError(
      "ORGANIZATION_NOT_ACTIVE",
      "Nalog još nije aktivan. Pristup počinje na zakazani datum.",
    );
  }

  // Enforce RESTRICTED mode: block anything not on the explicit allowlist.
  // SUPER_ADMIN is exempt so support can act on the tenant while it's frozen.
  if (org.organizationStatus === "RESTRICTED" && !superAdmin && org.organizationType !== "AGENCY") {
    const allowlist = await getRestrictedModeAllowlist();
    if (!allowlist.has(permission)) {
      throw new AuthError(
        "ORGANIZATION_RESTRICTED",
        "Pristup je privremeno ograničen zbog neizmirenih obaveza. Molimo izmirite fakturu da biste nastavili sa radom.",
      );
    }
  }

  if (superAdmin) {
    return { session, organization: org, isSuperAdmin: true };
  }

  if (
    org.organizationType === "INVESTOR" &&
    permission !== "organization.read" &&
    permission !== "organization.manage"
  ) {
    const setupDone = await isInvestorOrgSetupComplete(org.organizationId);
    if (!setupDone) {
      throw new AuthError(
        "FORBIDDEN",
        "Organizacija još nije podešena. Vlasnik mora da popuni podatke firme pre korišćenja aplikacije.",
      );
    }
  }

  if (
    org.organizationType === "AGENCY" &&
    permission !== "organization.read" &&
    permission !== "organization.manage"
  ) {
    const setupDone = await isAgencyOrgSetupComplete(org.organizationId);
    if (!setupDone) {
      throw new AuthError(
        "FORBIDDEN",
        "Prvo popunite sva obavezna polja agencije (sve sem sajta) da biste koristili portal.",
      );
    }
  }

  if (
    org.organizationType === "MANAGER" &&
    permission !== "organization.read" &&
    permission !== "organization.manage"
  ) {
    const setupDone = await isManagerOrgSetupComplete(org.organizationId);
    if (!setupDone) {
      throw new AuthError(
        "FORBIDDEN",
        "Prvo popunite osnovne podatke upravnika zgrada (naziv, PIB, adresu) da biste koristili modul.",
      );
    }
  }

  if (!(await checkOrgRolePermission(org.organizationRole, permission))) {
    throw new AuthError("FORBIDDEN", "Nemate ovlašćenje za ovu radnju.");
  }

  // Modularna provera (Faza 3).
  // Dodajemo korake: modul state → feature state. Pipeline se ponaša po
  // `platform_security_settings.moduleAuthzMode`:
  //   - "off": preskače se (postojeće ponašanje).
  //   - "shadow": računa, upisuje shadow-deny u audit log, ali propušta.
  //   - "enforce": odbija sa MODULE_INACTIVE / FEATURE_DISABLED.
  // Core modul i Core permisije NIKAD ne gase pristup (resolveEffectiveModuleState
  // za `core` uvek vraća ACTIVE).
  await enforceModuleAndFeature({
    permission,
    organizationId: org.organizationId,
    actorUserId: session.user.id,
  });

  return { session, organization: org, isSuperAdmin: false };
}

interface ModuleEnforcementArgs {
  permission: PermissionString;
  organizationId: string;
  actorUserId: string;
}

async function enforceModuleAndFeature(args: ModuleEnforcementArgs): Promise<void> {
  const mapped = findModuleAndFeatureForPermission(args.permission);
  if (!mapped) {
    // Permisija nije mapirana u registru. Ne blokiramo, ali upozorenje
    // pomaže rano u razvoju: svaka nova permisija mora da uđe u manifest
    // modula (osim prelaznog perioda).
    logger.warn("module.permission_unmapped", {
      action: "require_permission",
      permission: args.permission,
    });
    return;
  }

  // Core modul uvek prolazi — nema potrebe zvati servis.
  if (mapped.moduleId === "core") return;

  const settings = await getPlatformSecuritySettings();
  if (settings.moduleAuthzMode === "off") return;

  const moduleRes = await resolveEffectiveModuleState(
    args.organizationId,
    mapped.moduleId,
  );
  const featureRes = await resolveEffectiveFeatureState(
    args.organizationId,
    mapped.featureId,
  );

  const moduleBlocked = !moduleRes.active;
  const featureBlocked = featureRes != null && featureRes.state === "DISABLED";

  if (!moduleBlocked && !featureBlocked) return;

  const errorCode = moduleBlocked ? "MODULE_INACTIVE" : "FEATURE_DISABLED";
  const errorMessage = moduleBlocked
    ? `Modul "${mapped.moduleId}" nije aktivan za ovu organizaciju.`
    : `Funkcionalnost nije dostupna u trenutnom paketu.`;

  if (settings.moduleAuthzMode === "shadow") {
    // Shadow — samo zabeleži u audit log i propusti.
    await prisma.auditLog
      .create({
        data: {
          organizationId: args.organizationId,
          actorUserId: args.actorUserId,
          action: "module.shadow_deny",
          entityType: "ModuleGate",
          entityId: mapped.moduleId,
          metadata: {
            permission: args.permission,
            moduleId: mapped.moduleId,
            featureId: mapped.featureId,
            moduleState: moduleRes.state,
            featureState: featureRes?.state ?? null,
            featureSource: featureRes?.source ?? null,
            wouldThrow: errorCode,
          },
        },
      })
      .catch((err: unknown) => {
        logger.warn("module.shadow_deny_audit_failed", {
          action: "require_permission",
          error: (err as Error)?.message,
        });
      });
    return;
  }

  // enforce
  throw new AuthError(errorCode, errorMessage);
}

/**
 * Assert the caller has SUPER_ADMIN role. Used by platform-admin routes.
 */
export async function requireSuperAdmin(): Promise<PlatformAuthorizedContext> {
  const session = await requireSession();
  if (!isSuperAdmin(session)) {
    throw new AuthError(
      "PLATFORM_ADMIN_REQUIRED",
      "Ovoj operaciji može pristupiti samo administrator platforme.",
    );
  }
  return { session, isSuperAdmin: true };
}

/**
 * Require a platform-scoped permission (i.e. `platform.*`). Only SUPER_ADMIN
 * users can pass this check. Does NOT require an active organization.
 */
export async function requirePlatformPermission(
  permission: PermissionString,
): Promise<PlatformAuthorizedContext> {
  const ctx = await requireSuperAdmin();
  if (!(await checkPlatformRolePermission(permission))) {
    throw new AuthError("FORBIDDEN", "Nemate ovlašćenje za ovu radnju.");
  }
  return ctx;
}

/**
 * Assert the caller is a member of a specific organization. Useful when
 * pre-loading data outside a permission-guarded route (e.g. resolving a
 * document owner). Throws on mismatch.
 */
export function assertOrgMembership(ctx: AuthorizedContext, organizationId: string): void {
  if (ctx.isSuperAdmin) return;
  if (ctx.organization.organizationId !== organizationId) {
    throw new AuthError("ORGANIZATION_ACCESS_DENIED", "Podatak ne pripada Vašoj organizaciji.");
  }
}
