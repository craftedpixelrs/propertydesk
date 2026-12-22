/**
 * Module and Feature Registry — type definitions.
 *
 * Moduli i funkcionalnosti su **izvor istine** za modularnu platformu.
 * Ovde definišemo ključne tipove, a `src/modules/registry/define.ts`
 * izlaže `defineModule`/`defineFeature` helpere.
 *
 * Pravila:
 *   - Svaki modul mora imati jedinstven `id`.
 *   - Svaki feature pripada tačno jednom modulu.
 *   - Svaka permisija ili route scope pripada tačno jednom modulu.
 *   - Modul `core` je obavezan, nikada se ne deaktivira.
 *
 * Fazama 2 i 3 (ovaj i sledeći PR) registar se pali u `shadow` režimu
 * — pipeline računa efektivno stanje ali ne odbija pristup. Prebacivanje
 * u `enforce` je kontrolisana odluka opsluživanja.
 */

import type { PermissionString } from "@/server/permissions/access-control";

// ---------------------------------------------------------------------------
// Osnovni identifikatori
// ---------------------------------------------------------------------------

/**
 * Lista svih podržanih modula. Nova vrednost zahteva:
 *   1) novi `src/modules/<id>/manifest.ts`,
 *   2) uvoz manifesta u `src/modules/registry/index.ts`,
 *   3) ažurirani `docs/MODULE_REGISTRY.md`.
 */
export const MODULE_IDS = [
  "core",
  "sales",
  "projects",
  "finance",
  "manager",
] as const;

export type ModuleId = (typeof MODULE_IDS)[number];

/**
 * Stabilan ključ feature-a. Uvek `kebab-case`, globalno jedinstven.
 * Format preporučen `<domain>.<feature>` (npr. `sales.reservations-public`).
 */
export type FeatureId = string;

// ---------------------------------------------------------------------------
// Stanja modula / feature-a
// ---------------------------------------------------------------------------

/**
 * Stanja modula po organizaciji. Izračunato stanje ("efektivno")
 * uzima u obzir zakazivanje, organizacijski status i feature override.
 */
export type ModuleState =
  | "ACTIVE" // normalno dostupan
  | "TRIAL" // trial period, važi do `trialEndsAt`
  | "SUSPENDED" // privremeno obustavljen (npr. billing)
  | "INACTIVE" // nikad aktiviran ili ugašen bez čuvanja istorije
  | "SCHEDULED_ACTIVATION" // aktivacija u budućnosti
  | "SCHEDULED_DEACTIVATION"; // deaktivacija u budućnosti

export type FeatureState = "ENABLED" | "DISABLED" | "INHERIT";

// ---------------------------------------------------------------------------
// Manifest tipovi
// ---------------------------------------------------------------------------

export interface NavigationItemDefinition {
  /** Interni ključ stavke u navigaciji. Jedinstven po modulu. */
  key: string;
  /** Prevodni ključ (sr/en) ili tekst (fallback). */
  label: string;
  /** Href unutar aplikacije. */
  href: string;
  /**
   * Permisija koju član mora imati da bi video stavku. Ako je null,
   * stavka je vidljiva svim članovima organizacije koja ima feature
   * ENABLED.
   */
  requiredPermission?: PermissionString | null;
  /** Grupa u sidebar-u (npr. "sales", "projects"). */
  group?: string;
  /** Ikonica (mapira se na Lucide u UI sloju). */
  icon?: string;
  /** Redosled unutar grupe. Niže = više. */
  order?: number;
  /** Prikazati samo kad je feature u ovom stanju. Default: ["ENABLED"]. */
  visibleWhen?: FeatureState[];
}

export interface DashboardCardDefinition {
  /** Interni ključ. */
  key: string;
  /** Lazy loader za server komponentu kartice. */
  load: () => Promise<{ default: React.ComponentType<{ organizationId: string }> }>;
  /** Redosled. */
  order?: number;
  /** Required permisije — član mora imati sve. */
  requiredPermissions?: PermissionString[];
  /** Kolone u gridu (1-3). */
  span?: 1 | 2 | 3;
}

export interface SearchProviderDefinition {
  /** Interni ključ (npr. "sales.leads"). */
  key: string;
  /** Prevodni ključ oznake. */
  label: string;
  /** Fetcher funkcija (dinamički import). */
  load: () => Promise<{
    default: (args: { organizationId: string; q: string; limit?: number }) => Promise<
      Array<{ id: string; title: string; subtitle?: string; href: string }>
    >;
  }>;
  /** Permisija koju član mora imati. */
  requiredPermission?: PermissionString | null;
}

export interface JobReferenceDefinition {
  /** Ime jobа kao u `src/server/jobs/definitions.ts`. */
  name: string;
  /** Kratak opis zašto modul koristi job. */
  reason: string;
}

export interface FeatureDefinition {
  /** Globalno jedinstven feature ID. */
  id: FeatureId;
  /** Kratak srpski naziv. */
  name: string;
  /** Jedna rečenica — šta feature omogućava. */
  description: string;
  /**
   * Permisije koje feature "čuva". Pipeline za svaku od ovih permisija
   * dodatno proverava da li je feature omogućen (ENABLED) + modul ACTIVE.
   * Prazna lista = feature se gatuje samo kroz UI (npr. dashboard card).
   */
  permissions: PermissionString[];
  /**
   * Da li je feature po default-u uključen kad se modul aktivira.
   * `true` za obavezne, `false` za opcione.
   */
  defaultEnabled: boolean;
  /**
   * Oznake. Npr. `["grandfathered"]` za feature koji je uvek uključen za
   * postojeće tenant-e bez obzira na paket.
   */
  tags?: string[];
}

export interface ModuleContractReference {
  /** Modul koji "nudi" API. */
  from: ModuleId;
  /** Modul koji "koristi" API. */
  to: ModuleId;
  /** Ime ugovora (kasnije u Fazi 8 mapira na src/modules/contracts/*). */
  contract: string;
  /**
   * Da li je veza obavezna. Ako je `false`, modul mora imati graceful
   * fallback kad druga strana nije aktivna.
   */
  required: boolean;
}

export interface ModuleManifest {
  /** Jedinstven ID. */
  id: ModuleId;
  /** Srpski naziv. */
  name: string;
  /** Jedna rečenica opis. */
  description: string;
  /**
   * `core` je obavezan i nikad se ne deaktivira. Komercijalni moduli
   * mogu biti uključeni ili isključeni po organizaciji.
   */
  kind: "core" | "commercial";
  /**
   * Za koje tipove organizacija je modul primenjiv. Null = svaka
   * organizacija može dobiti modul.
   */
  applicableTypes?: Array<"INVESTOR" | "AGENCY" | "MANAGER">;
  /** Boja koja se koristi u UI badge-u. */
  badgeColor?: string;
  /** Lucide ikonica (string ime). */
  icon?: string;
  /**
   * Da li je modul vidljiv krajnjem korisniku u Module Switcher-u.
   * `false` samo za `core` — pozadinski sloj.
   */
  visibleInSwitcher: boolean;
  /** Feature-i koje modul nosi. */
  features: FeatureDefinition[];
  /** Navigacija koju modul doprinosi glavnom sidebar-u. */
  navigation?: NavigationItemDefinition[];
  /** Kartice koje se pojavljuju na globalnom Overview dashboard-u. */
  dashboardCards?: DashboardCardDefinition[];
  /** Pretraga koju modul dodaje globalnoj search funkciji. */
  searchProviders?: SearchProviderDefinition[];
  /**
   * Prefiksi URL-ova za koje modul "odgovara" (koriste se u Faza 10
   * UI breadcrumbs i navigaciji). Preciznije rute idu kroz permisije.
   */
  routePrefixes?: string[];
  /**
   * Prefiksi API ruta (npr. `/api/v1/projekti`) — koriste se u testu
   * pokrivenosti ruta (Faza 3).
   */
  apiPrefixes?: string[];
  /** Scheduler poslovi koje modul koristi. */
  jobs?: JobReferenceDefinition[];
  /**
   * Zavisnosti ka drugim modulima — čisto informativno za Impact
   * Preview u Super Adminu. Ne menja ponašanje pipeline-a.
   */
  dependsOn?: ModuleId[];
  /** Integracije — Faza 8 ih materijalizuje. */
  contracts?: ModuleContractReference[];
  /**
   * Oznake. Npr. `["grandfathered"]` da je modul po default-u ACTIVE za
   * sve postojeće organizacije.
   */
  tags?: string[];
}

// ---------------------------------------------------------------------------
// Rezolvisano stanje
// ---------------------------------------------------------------------------

export interface EffectiveModuleResolution {
  moduleId: ModuleId;
  state: ModuleState;
  /** `true` kad modul može da se koristi (ACTIVE ili TRIAL koji nije istekao). */
  active: boolean;
  /** Razlog za INACTIVE/SUSPENDED (za UI badge). */
  reason?: string;
  /** Datum zakazane aktivacije/deaktivacije (ISO). */
  scheduledAt?: string;
  /** Datum isteka trial-a (ISO). */
  trialEndsAt?: string;
  /** `true` kad je modul upaljen po grandfather pravilu. */
  grandfathered: boolean;
}

export interface EffectiveFeatureResolution {
  featureId: FeatureId;
  moduleId: ModuleId;
  /** Finalno stanje posle inherit → platform flag → per-org override. */
  state: "ENABLED" | "DISABLED";
  /** Izvor konačne odluke (za audit log i UI). */
  source:
    | "module-inactive"
    | "default-enabled"
    | "default-disabled"
    | "platform-flag"
    | "organization-override";
  /** `true` kad je feature uveden kao grandfathered. */
  grandfathered: boolean;
}

// ---------------------------------------------------------------------------
// Pipeline režim (shared sa `platform_security_settings`)
// ---------------------------------------------------------------------------

export type ModuleAuthzMode = "off" | "shadow" | "enforce";
