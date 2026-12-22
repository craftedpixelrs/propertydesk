/**
 * Eksplicitna lista API i stranica koje smeju da se izlažu bez poziva
 * `requirePermission` / `requireSuperAdmin` / `requirePlatformPermission`.
 *
 * Svaka ruta koja NIJE u ovoj listi mora da ima bar jedan require-poziv —
 * test `src/tests/modules/route-coverage.test.ts` čuva pravilo.
 *
 * Kategorije:
 *   - JAVNE rute (ne zahtevaju sesiju): /api/public/*, /api/v1/public/*,
 *     /api/auth/*, javni share linkovi, mikrosajt, health.
 *   - SISTEMSKE rute: /api/v1/jobs/[name] (CRON secret),
 *     /api/webhooks/* (webhook secret), /api/health.
 *   - SESSION-ONLY rute: potreban je login, ali nema per-permisija
 *     (npr. /api/v1/me, notifications, onboarding). One same čitaju
 *     `requireSession()` i obavljaju tenant-isolated rad bez permission
 *     resursa. Ulaze u listu da bi route-coverage test znao da nisu propust.
 *   - CORE SUPER_ADMIN rute koje koriste `requireSession` + ručnu proveru
 *     `isSuperAdmin(session)` zbog istorijskih razloga (Property Desk CRM
 *     tim) — te se tretiraju kao "manually-guarded", a dugoročno će biti
 *     prepisane na `requirePlatformPermission`.
 */

export const PUBLIC_ROUTE_PATHS: readonly string[] = [
  // --------- Autentifikacija (Better Auth cover-all) ---------
  "/api/auth/[...all]",

  // --------- Ping / docs ---------
  "/api/docs",
  "/api/health",
  "/api/v1/health",
  "/api/v1/health/ready",

  // --------- Javni mikrosajt (share link, kupac, rezervacija) ---------
  "/api/public/share/[token]/image/[documentId]",
  "/api/v1/public/agencies/register",
  "/api/v1/public/invitations/[id]/accept",
  "/api/v1/public/invitations/[id]/register",
  "/api/v1/public/organization-logo/[organizationId]",
  "/api/v1/public/project-cover/[documentId]",
  "/api/v1/public/reservation-requests/[id]/qr",
  "/api/v1/public/resident/documents/[id]/download",
  "/api/v1/public/resident/tickets",
  "/api/v1/public/sale-portal/[token]/documents/[documentId]",
  "/api/v1/public/sale-portal/[token]/proof",
  "/api/v1/public/share/[token]/reserve",
  "/d/[token]",

  // --------- Sistemske (CRON / webhook secreti) ---------
  "/api/v1/jobs/[name]",
  "/api/webhooks/viber",

  // --------- Stanarski magic link portal ---------
  "/(stanar)/stanar/odjava",
  "/api/stanar/dues/[id]/pdf",

  // --------- Session-only, bez per-resource permisije ---------
  "/api/v1/me",
  "/api/v1/me/email",
  "/api/v1/me/password",
  "/api/v1/notifications",
  "/api/v1/notifications/read-all",
  "/api/v1/notifications/[id]/read",
  "/api/v1/onboarding/dismiss",
  "/api/v1/onboarding/resurface",
  "/api/v1/organizations",
  "/api/v1/search",
  "/api/v1/marketing/leads",

  // --------- Property Desk CRM tim (manually-guarded sa isSuperAdmin) ---------
  "/api/v1/platform/property-desk/lead-tasks/[id]",
  "/api/v1/platform/property-desk/lead-tasks/[id]/complete",
  "/api/v1/platform/property-desk/leads",
  "/api/v1/platform/property-desk/leads/bulk",
  "/api/v1/platform/property-desk/leads/[id]",
  "/api/v1/platform/property-desk/leads/[id]/activities",
  "/api/v1/platform/property-desk/leads/[id]/convert",
  "/api/v1/platform/property-desk/leads/[id]/tasks",
  "/api/v1/platform/property-desk/tasks",
  "/api/v1/platform/property-desk/team",
  "/api/v1/platform/property-desk/team/[id]",
];

const PUBLIC_SET = new Set(PUBLIC_ROUTE_PATHS);

/**
 * Da li je ruta (u Next.js path notaciji — `/[param]`) poznata kao
 * javna / sistemska / session-only?
 */
export function isPublicRoute(routePath: string): boolean {
  return PUBLIC_SET.has(routePath);
}
