import "server-only";

import { getModules } from "@/modules/registry";
import type { ModuleId, ModuleManifest, NavigationItemDefinition } from "@/modules/types";
import { getOrganizationModules } from "@/server/services/modules/module-state.service";
import type { PermissionString } from "@/server/permissions/access-control";

/**
 * Faza 10 — izvor istine za Module Switcher i modulsku navigaciju u UI-u.
 *
 * `getModules()` daje statičku listu manifesta; ovde je spajamo sa
 * efektivnim stanjem (koji su moduli aktivni za ovu organizaciju) i
 * sa permisijama korisnika. UI ne mora da zna detalje — samo dobije
 * listu `{ module, state, nav: [...] }`.
 */

export interface NavModuleView {
  moduleId: ModuleId;
  name: string;
  description: string;
  icon?: string;
  badgeColor?: string;
  state:
    | "ACTIVE"
    | "SUSPENDED"
    | "INACTIVE"
    | "TRIAL"
    | "SCHEDULED_ACTIVATION"
    | "SCHEDULED_DEACTIVATION";
  active: boolean;
  visibleInSwitcher: boolean;
  firstHref: string | null;
  navigation: NavigationItemDefinition[];
}

export async function loadNavModules(args: {
  organizationId: string | null;
  permissions: PermissionString[];
  isSuperAdmin: boolean;
}): Promise<NavModuleView[]> {
  const permSet = new Set(args.permissions);
  const canSee = (p?: PermissionString) => !p || args.isSuperAdmin || permSet.has(p);

  const [stateRows] = await Promise.all([
    args.organizationId
      ? getOrganizationModules(args.organizationId)
      : Promise.resolve(
          getModules().map((m) => ({
            moduleId: m.id,
            state: m.id === "core" ? "ACTIVE" : ("INACTIVE" as const),
            active: m.id === "core",
            grandfathered: false,
          })),
        ),
  ]);

  const stateById = new Map(stateRows.map((r) => [r.moduleId, r]));
  const views: NavModuleView[] = [];

  for (const manifest of getModules()) {
    const state = stateById.get(manifest.id);
    const effectiveActive = Boolean(state?.active);
    const visibleNav = (manifest.navigation ?? [])
      .filter((item) => canSee(item.requiredPermission as PermissionString | undefined))
      .sort((a, b) => (a.order ?? 100) - (b.order ?? 100));

    views.push({
      moduleId: manifest.id,
      name: manifest.name,
      description: manifest.description,
      icon: manifest.icon,
      badgeColor: manifest.badgeColor,
      state: (state?.state ?? "INACTIVE") as NavModuleView["state"],
      active: effectiveActive,
      visibleInSwitcher: manifest.visibleInSwitcher ?? true,
      firstHref: visibleNav[0]?.href ?? firstRoutePrefix(manifest),
      navigation: visibleNav,
    });
  }

  return views;
}

function firstRoutePrefix(manifest: ModuleManifest): string | null {
  const prefix = manifest.routePrefixes?.[0];
  return prefix ?? null;
}
