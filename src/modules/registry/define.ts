/**
 * Helperi za deklaraciju modula i funkcionalnosti.
 *
 * Koristi se iz `src/modules/<id>/manifest.ts`:
 *
 *   export default defineModule({ ... });
 *
 * Validacija osnovnih pravila (jedinstveni ID feature-a, permisija ne
 * pripada dvama modulima, itd.) radi se u `src/modules/registry/index.ts`
 * posle učitavanja svih manifesta.
 */

import type {
  FeatureDefinition,
  ModuleManifest,
  NavigationItemDefinition,
  DashboardCardDefinition,
  SearchProviderDefinition,
} from "@/modules/types";

export function defineModule(manifest: ModuleManifest): ModuleManifest {
  // Thin identity helper — tipovi su u types.ts, ovo služi samo za
  // konzistentnu "defineX" formu kao Next-ov defineConfig.
  return manifest;
}

export function defineFeature(feature: FeatureDefinition): FeatureDefinition {
  return feature;
}

export function defineNavigation(
  items: NavigationItemDefinition[],
): NavigationItemDefinition[] {
  return items;
}

export function defineDashboardCards(
  cards: DashboardCardDefinition[],
): DashboardCardDefinition[] {
  return cards;
}

export function defineSearchProviders(
  providers: SearchProviderDefinition[],
): SearchProviderDefinition[] {
  return providers;
}
