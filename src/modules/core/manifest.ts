/**
 * Core modul — osnovni sloj platforme.
 *
 * Nikad se ne deaktivira. Pokriva:
 *   - autentifikaciju i sesije
 *   - organizacije, članstva, uloge, pozive
 *   - audit log
 *   - biblioteku dokumenata (opšta dokumenta van prodaje/projekta)
 *   - globalna podešavanja i tenant settings
 *   - pretplata (čitanje), billing (čitanje); izmene su u platform scope-u
 *
 * Napomena: `platform.*` i `billing.*` (settings/plan/subscription.manage,
 * invoice.manage, itd.) su SUPER_ADMIN-only i njih gatujemo pojedinačno
 * u `requirePlatformPermission`. Core ih nabraja da bi route coverage
 * test znao da je ispod kontrole.
 */
import { defineModule } from "@/modules/registry/define";

export default defineModule({
  id: "core",
  name: "Core",
  description:
    "Osnovni sloj platforme: autentifikacija, organizacije, članovi, uloge, audit log, biblioteka dokumenata i globalna podešavanja. Uvek aktivan.",
  kind: "core",
  applicableTypes: ["INVESTOR", "AGENCY", "MANAGER"],
  visibleInSwitcher: false,
  icon: "settings",
  routePrefixes: [
    "/administracija",
    "/pozivi",
    "/podesavanja",
    "/naplata",
    "/dashboard",
  ],
  apiPrefixes: [
    "/api/auth",
    "/api/v1/organizations",
    "/api/v1/members",
    "/api/v1/users",
    "/api/v1/sessions",
    "/api/v1/audit",
    "/api/v1/platform",
    "/api/v1/notifications",
    "/api/v1/subscriptions",
    "/api/v1/billing",
    "/api/v1/share-links",
    "/api/v1/jobs",
    "/api/v1/ops",
    "/api/v1/security",
    "/api/v1/health",
  ],
  features: [
    {
      id: "core.organization",
      name: "Organizacije i članstvo",
      description:
        "Kreiranje organizacije, podešavanje profila, pozivi i uloge članova.",
      permissions: [
        "organization.manage",
        "organization.read",
        "organization.members:manage",
        "organization.suspend",
        "organization.templates",
        "invitation.create",
        "invitation.cancel",
        "member.create",
        "member.update",
        "member.delete",
      ],
      defaultEnabled: true,
    },
    {
      id: "core.audit",
      name: "Audit log",
      description:
        "Čitanje audit zapisa — svaka tenant-owned organizacija ima svoj deo.",
      permissions: ["audit.read"],
      defaultEnabled: true,
    },
    {
      id: "core.documents-library",
      name: "Biblioteka dokumenata",
      description:
        "Osnovne operacije nad dokumentima: pregled i čuvanje opštih fajlova van prodajnog/projektnog toka.",
      permissions: ["document.read", "document.manage"],
      defaultEnabled: true,
    },
    {
      id: "core.reports",
      name: "Izveštaji (čitanje)",
      description: "Pristup izveštajima na koje član ima pravo.",
      permissions: ["report.read"],
      defaultEnabled: true,
    },
    {
      id: "core.tenant-billing-viewer",
      name: "Pregled pretplate i faktura",
      description:
        "Tenant-strana pretplate: pregled plana, periodа, faktura i uplata. Izmene su u platform scope-u.",
      permissions: [
        "billing.read",
        "billing.subscription.read",
        "billing.invoice.read",
        "billing.payment.read",
      ],
      defaultEnabled: true,
    },
    {
      id: "core.viber-notifications",
      name: "Viber obaveštenja",
      description:
        "Vlasnik investitora može da uključi ili isključi slanje Viber poruka kupcima o naplati.",
      permissions: ["organization.viber"],
      defaultEnabled: false,
      tags: ["opt-in"],
    },
    {
      id: "core.platform-admin",
      name: "Platforma — administracija",
      description:
        "Administracija platforme (samo SUPER_ADMIN): korisnici, impersonacija, upravljanje svim organizacijama.",
      permissions: [
        "platform.organization:manage",
        "platform.impersonate",
        "platform.user:manage",
      ],
      defaultEnabled: true,
    },
    {
      id: "core.platform-billing",
      name: "Platforma — billing operacije",
      description:
        "SaaS billing operacije koje izvršava SUPER_ADMIN: planovi, pretplate, fakture, uplate, SEF, bank statement import.",
      permissions: [
        "billing.settings.manage",
        "billing.plan.manage",
        "billing.subscription.manage",
        "billing.invoice.manage",
        "billing.invoice.cancel",
        "billing.payment.record",
        "billing.payment.reverse",
        "billing.bankstatement.import",
        "billing.bankstatement.review",
        "billing.sef.manage",
        "billing.jobs.run",
        "billing.template.manage",
        "billing.profile.manage",
        "billing.bankaccount.manage",
      ],
      defaultEnabled: true,
    },
    {
      id: "core.user-admin-tools",
      name: "Platforma — korisnički alati",
      description:
        "Better Auth admin plugin gates (impersonate, ban, manage sessions). Rezervisano za SUPER_ADMIN.",
      permissions: [
        "user.create",
        "user.list",
        "user.set-role",
        "user.ban",
        "user.impersonate",
        "user.impersonate-admins",
        "user.delete",
        "user.set-password",
        "user.set-email",
        "user.get",
        "user.update",
        "session.list",
        "session.revoke",
        "session.delete",
      ],
      defaultEnabled: true,
    },
  ],
  navigation: [
    {
      key: "dashboard",
      label: "Pregled",
      href: "/dashboard",
      requiredPermission: null,
      group: "core",
      icon: "layout-dashboard",
      order: 0,
    },
    {
      key: "administracija",
      label: "Administracija",
      href: "/administracija",
      requiredPermission: "organization.manage",
      group: "settings",
      icon: "settings",
      order: 90,
    },
    {
      key: "naplata",
      label: "Naplata",
      href: "/naplata",
      requiredPermission: "billing.read",
      group: "settings",
      icon: "credit-card",
      order: 91,
    },
    {
      key: "pozivi",
      label: "Pozivi",
      href: "/pozivi",
      requiredPermission: "invitation.create",
      group: "settings",
      icon: "mail",
      order: 92,
    },
  ],
  jobs: [
    {
      name: "expire-subscriptions",
      reason: "Gase trial/plaćeni periodi, tenant prelazi u RESTRICTED.",
    },
    {
      name: "trial-expiration-notifications",
      reason: "Obaveštavaju vlasnike da im trial ističe.",
    },
    {
      name: "backup-verify",
      reason: "Nedeljna verifikacija backup fajla.",
    },
    {
      name: "purge-deleted-documents",
      reason: "Čišćenje obrisanih dokumenata iz storage-a posle 45 dana.",
    },
  ],
});
