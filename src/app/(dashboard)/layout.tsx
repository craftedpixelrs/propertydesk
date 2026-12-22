import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import type { ReactNode } from "react";

import { loadUserContext } from "@/server/auth/context";
import {
  isAgencyOrgSetupComplete,
  isInvestorOrgSetupComplete,
  isManagerOrgSetupComplete,
  loadOrganizationProfile,
} from "@/server/services/organization-admin.service";
import { SidebarNav } from "@/components/app/sidebar-nav";
import { BottomNav } from "@/components/app/bottom-nav";
import { MobileHeader } from "@/components/app/mobile-header";
import { ImpersonationBanner } from "@/components/app/impersonation-banner";
import { UserContextProvider } from "@/components/app/user-context";
import { OrganizationSetupWait } from "@/features/settings/organization-setup-wait";
import { OrganizationProfileForm } from "@/features/settings/organization-profile-form";
import { NotYetActivePanel } from "@/features/settings/not-yet-active-panel";
import { RestrictedAccessPanel } from "@/features/settings/restricted-access-panel";
import { loadOrganizationBranding } from "@/server/services/organization-logo.service";
import { loadNavModules } from "@/server/services/modules/nav.service";
import { PageGuide } from "@/features/guides/page-guide";
import { SessionToolbar } from "@/components/app/session-toolbar";
import { TwoFactorSettings } from "@/features/settings/two-factor-settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: { index: false, follow: false, nocache: true },
};

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const ctx = await loadUserContext();
  if (!ctx) redirect("/sign-in");

  const hasPropertyDeskAccess = ctx.isSuperAdmin || Boolean(ctx.propertyDeskTeam?.enabled);

  let lockNav = false;
  let gatedChildren: ReactNode = children;

  const mustEnroll = ctx.twoFactorRequired && !ctx.twoFactorEnabled && !ctx.session.impersonatedBy;

  if (mustEnroll) {
    lockNav = true;
    gatedChildren = (
      <TwoFactorSettings enabled={false} required impersonating={false} requiredGate />
    );
  } else if (
    !ctx.isSuperAdmin &&
    ctx.activeOrganization?.activationPending &&
    ctx.activeOrganization.activatesAt
  ) {
    lockNav = true;
    gatedChildren = <NotYetActivePanel activatesAt={ctx.activeOrganization.activatesAt} />;
  } else if (
    !ctx.isSuperAdmin &&
    ctx.activeOrganization?.status === "RESTRICTED" &&
    ctx.activeOrganization.type !== "AGENCY"
  ) {
    lockNav = true;
    const pathname = (await headers()).get("x-pathname") ?? "";
    const billingPath =
      pathname === "/podesavanja/pretplata" ||
      pathname === "/podesavanja/profil" ||
      pathname.startsWith("/podesavanja/fakture");
    gatedChildren = billingPath ? (
      children
    ) : (
      <RestrictedAccessPanel organizationId={ctx.activeOrganization.id} />
    );
  } else if (
    !ctx.isSuperAdmin &&
    (ctx.activeOrganization?.type === "INVESTOR" ||
      ctx.activeOrganization?.type === "AGENCY" ||
      ctx.activeOrganization?.type === "MANAGER")
  ) {
    const setupDone =
      ctx.activeOrganization.type === "INVESTOR"
        ? await isInvestorOrgSetupComplete(ctx.activeOrganization.id)
        : ctx.activeOrganization.type === "AGENCY"
          ? await isAgencyOrgSetupComplete(ctx.activeOrganization.id)
          : await isManagerOrgSetupComplete(ctx.activeOrganization.id);
    if (!setupDone) {
      lockNav = true;
      const canFill = ctx.permissions.includes("organization.manage");
      if (!canFill) {
        gatedChildren = <OrganizationSetupWait />;
      } else {
        const { organization, quota } = await loadOrganizationProfile(ctx.activeOrganization.id);
        gatedChildren = (
          <div className="space-y-4">
            <OrganizationProfileForm
              organization={{
                id: organization.id,
                name: organization.name,
                slug: organization.slug,
              }}
              profile={organization.profile}
              subscription={
                organization.subscription
                  ? {
                      plan: {
                        code: organization.subscription.plan.code,
                        name: organization.subscription.plan.name,
                      },
                      status: organization.subscription.status,
                      trialEndsAt: organization.subscription.trialEndsAt,
                    }
                  : null
              }
              quota={quota}
              orgType={ctx.activeOrganization.type}
            />
          </div>
        );
      }
    }
  }

  const branding = ctx.activeOrganization
    ? await loadOrganizationBranding(ctx.activeOrganization.id)
    : null;

  const moduleViews = await loadNavModules({
    organizationId: ctx.activeOrganization?.id ?? null,
    permissions: ctx.permissions,
    isSuperAdmin: ctx.isSuperAdmin,
  });
  const switcherModules = moduleViews
    .filter((m) => m.visibleInSwitcher && m.moduleId !== "core")
    .map((m) => ({
      moduleId: m.moduleId,
      name: m.name,
      description: m.description,
      state: m.state,
      active: m.active,
      firstHref: m.firstHref,
      badgeColor: m.badgeColor,
    }));

  const navProps = {
    organizationType: ctx.activeOrganization?.type ?? null,
    permissions: ctx.permissions,
    isSuperAdmin: ctx.isSuperAdmin,
    hasPropertyDeskAccess,
    branding,
    modules: switcherModules,
  };

  return (
    <UserContextProvider
      value={{
        user: ctx.user,
        isSuperAdmin: ctx.isSuperAdmin,
        activeOrganization: ctx.activeOrganization,
        propertyDeskTeam: ctx.propertyDeskTeam,
        permissions: ctx.permissions,
      }}
    >
      <div className="flex min-h-dvh w-full flex-col md:flex-row">
        <SidebarNav {...navProps} lockNav={lockNav} />
        <div className="flex min-w-0 flex-1 flex-col">
          <MobileHeader lockNav={lockNav} branding={branding} />
          <div className="sticky top-0 z-30">
            {ctx.session.impersonatedBy ? (
              <ImpersonationBanner
                userName={ctx.user.name}
                organizationName={ctx.activeOrganization?.name ?? null}
              />
            ) : null}
            <SessionToolbar />
          </div>
          <main id="main-content" role="main" className="flex-1 pb-24 md:pb-8">
            <div className="mx-auto w-full max-w-[90rem] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
              {gatedChildren}
            </div>
          </main>
        </div>
        {lockNav ? null : (
          <BottomNav
            organizationType={navProps.organizationType}
            permissions={navProps.permissions}
            isSuperAdmin={navProps.isSuperAdmin}
            hasPropertyDeskAccess={navProps.hasPropertyDeskAccess}
          />
        )}
        {lockNav ? null : <PageGuide />}
      </div>
    </UserContextProvider>
  );
}
