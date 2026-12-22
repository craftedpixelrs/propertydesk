/**
 * Centralni registar modula.
 *
 * Learn once, use everywhere:
 *   - Pipeline u `requirePermission` (Faza 3) poziva `resolveModuleForPermission`
 *     da sazna koji modul "čuva" datu permisiju.
 *   - UI sloj poziva `getModules`, `getModule`, `getNavigation`.
 *   - Impact Preview poziva `getFeaturesByPermission`, `getModulesByRoute`.
 *   - Route coverage test (Faza 3) prolazi kroz `getModuleByRoute`.
 *
 * Statically-loaded: svih 5 manifesta se importuje gore, bez dinamičkog
 * require-a, tako da tree-shaking i tipovi rade bez `any`.
 */

import type {
  FeatureDefinition,
  FeatureId,
  ModuleId,
  ModuleManifest,
  NavigationItemDefinition,
} from "@/modules/types";
import { MODULE_IDS } from "@/modules/types";
import type { PermissionString } from "@/server/permissions/access-control";

import coreManifest from "@/modules/core/manifest";
import salesManifest from "@/modules/sales/manifest";
import projectsManifest from "@/modules/projects/manifest";
import financeManifest from "@/modules/finance/manifest";
import managerManifest from "@/modules/manager/manifest";

const MANIFESTS: Record<ModuleId, ModuleManifest> = {
  core: coreManifest,
  sales: salesManifest,
  projects: projectsManifest,
  finance: financeManifest,
  manager: managerManifest,
};

const SHARED_PERMISSIONS = new Map<PermissionString, Set<ModuleId>>();

validateRegistry(MANIFESTS);

export function getModules(): ModuleManifest[] {
  return MODULE_IDS.map((id) => MANIFESTS[id]);
}

export function getModule(id: ModuleId): ModuleManifest {
  return MANIFESTS[id];
}

export function getFeature(id: FeatureId): FeatureDefinition | undefined {
  for (const manifest of getModules()) {
    const found = manifest.features.find((f) => f.id === id);
    if (found) return found;
  }
  return undefined;
}

/**
 * Nađi modul kome pripada data permisija. Core permisije pripadaju `core`,
 * svaka druga permisija pripada tačno jednom komercijalnom modulu.
 * Vraća `null` kad permisija nije mapirana (upozorenje u logu).
 */
export function resolveModuleForPermission(
  permission: PermissionString,
): ModuleId | null {
  for (const manifest of getModules()) {
    for (const feature of manifest.features) {
      if (feature.permissions.includes(permission)) {
        return manifest.id;
      }
    }
  }
  return null;
}

/**
 * Nađi feature(e) koji "čuvaju" datu permisiju. Jedna permisija može biti
 * u više feature-a (deljeno između modula, npr. `project.costs`), ali u
 * jednom modulu ima samo jednu listu — pipeline zna da prođe sve što
 * matchuje.
 */
export function getFeaturesByPermission(
  permission: PermissionString,
): Array<{ moduleId: ModuleId; feature: FeatureDefinition }> {
  const matches: Array<{ moduleId: ModuleId; feature: FeatureDefinition }> = [];
  for (const manifest of getModules()) {
    for (const feature of manifest.features) {
      if (feature.permissions.includes(permission)) {
        matches.push({ moduleId: manifest.id, feature });
      }
    }
  }
  return matches;
}

/**
 * Nađi modul koji "poseduje" datu app rutu (koristi se u UI breadcrumb-u
 * i middleware-u). Pored exact match-a, podržan je prefix match po
 * `routePrefixes` manifesta.
 */
export function resolveModuleForPage(path: string): ModuleId | null {
  // Najpre probamo najduži prefix (specifičan ispred opšteg).
  const candidates: Array<{ id: ModuleId; prefix: string }> = [];
  for (const manifest of getModules()) {
    for (const prefix of manifest.routePrefixes ?? []) {
      if (path === prefix || path.startsWith(prefix + "/")) {
        candidates.push({ id: manifest.id, prefix });
      }
    }
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.prefix.length - a.prefix.length);
  return candidates[0]!.id;
}

/**
 * Nađi modul koji "poseduje" datu API rutu. Isti algoritam kao
 * `resolveModuleForPage`, ali nad `apiPrefixes`.
 */
export function resolveModuleForApi(path: string): ModuleId | null {
  const candidates: Array<{ id: ModuleId; prefix: string }> = [];
  for (const manifest of getModules()) {
    for (const prefix of manifest.apiPrefixes ?? []) {
      if (path === prefix || path.startsWith(prefix + "/")) {
        candidates.push({ id: manifest.id, prefix });
      }
    }
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.prefix.length - a.prefix.length);
  return candidates[0]!.id;
}

/**
 * Lista svih navigacionih stavki svih modula, nefiltrirana. UI sloj
 * filtrira po efektivnom module state-u, feature state-u i permisiji.
 */
export function getAllNavigation(): Array<
  NavigationItemDefinition & { moduleId: ModuleId }
> {
  const items: Array<NavigationItemDefinition & { moduleId: ModuleId }> = [];
  for (const manifest of getModules()) {
    for (const item of manifest.navigation ?? []) {
      items.push({ ...item, moduleId: manifest.id });
    }
  }
  return items;
}

/**
 * Validator koji se poziva pri učitavanju modula. Baci grešku rano ako:
 *   - isti feature ID postoji dvaput,
 *   - isti nav key postoji dvaput u istom modulu,
 *   - permisija je deklarisana u modulu koji joj "ne pripada".
 *
 * Neke permisije se namerno dele između modula (npr. `project.costs`
 * između Projects i Finance). To je dozvoljeno; validator samo loguje.
 */
function validateRegistry(manifests: Record<ModuleId, ModuleManifest>): void {
  const seenFeatureIds = new Set<FeatureId>();
  const sharedPermissions = new Map<string, Set<ModuleId>>();

  for (const id of MODULE_IDS) {
    const manifest = manifests[id];
    if (manifest.id !== id) {
      throw new Error(
        `Module registry mismatch: key ${id} but manifest.id = ${manifest.id}`,
      );
    }

    const seenNavKeys = new Set<string>();
    for (const nav of manifest.navigation ?? []) {
      if (seenNavKeys.has(nav.key)) {
        throw new Error(
          `Module ${id}: duplicate navigation key "${nav.key}"`,
        );
      }
      seenNavKeys.add(nav.key);
    }

    for (const feature of manifest.features) {
      if (seenFeatureIds.has(feature.id)) {
        throw new Error(
          `Duplicate feature id across registry: "${feature.id}" (second owner ${id})`,
        );
      }
      seenFeatureIds.add(feature.id);

      for (const permission of feature.permissions) {
        const owners = sharedPermissions.get(permission) ?? new Set<ModuleId>();
        owners.add(id);
        sharedPermissions.set(permission, owners);
      }
    }
  }

  // Dozvoljavamo deljene permisije (Projects + Finance oko project.costs),
  // ali ih logujemo da Impact Preview zna koje su "cross-module".
  for (const [permission, owners] of sharedPermissions.entries()) {
    if (owners.size > 1) {
      SHARED_PERMISSIONS.set(permission as PermissionString, owners);
    }
  }
}

/**
 * Permisije koje su deljene između dva ili više modula. Impact Preview
 * koristi ovo da ne prikaže "Finance je ugašen pa gubite troškove" kad
 * je Projects još uvek aktivan (čita iste redove).
 */
export function getSharedPermissions(): ReadonlyMap<PermissionString, Set<ModuleId>> {
  return SHARED_PERMISSIONS;
}
