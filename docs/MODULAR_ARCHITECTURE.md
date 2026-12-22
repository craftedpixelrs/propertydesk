# Modularna arhitektura PropertyDesk-a

## 1. Pogled na proizvod

PropertyDesk postaje platforma sa Core slojem i tri komercijalna
modula (Sales, Projects, Finance) plus jednim zatečenim modulom
(Manager). Svaki modul može biti nezavisno aktiviran, deaktiviran,
stavljen na trial ili zakazan. Postojeća aplikacija radi nepromenjeno
dok je Core infrastruktura "default on" za sve stare organizacije.

```mermaid
flowchart TB
  subgraph commercial [Komercijalni moduli]
    direction LR
    Sales
    Projects
    Finance
    Manager[Manager zatecen]
  end
  subgraph core [PropertyDesk Core]
    direction TB
    Registry[Module + Feature Registry]
    Authz[Centralna autorizacija]
    Shared[Projekat, dokumenti, kontakti, audit, notifikacije, pretraga]
    Integrations[Integration Registry + outbox]
  end
  Sales --> core
  Projects --> core
  Finance --> core
  Manager --> core
  Sales -.->|opciono| Integrations
  Projects -.->|opciono| Integrations
  Finance -.->|opciono| Integrations
```

## 2. Osnovni principi

1. **Jedna aplikacija, jedna baza.** Moduli nisu mikroservisi.
2. **Core ne zna za module.** Core pruža primitive (projekat,
   dokumenti, komentari, audit, notifikacije, poslovi) koje moduli
   koriste. Module bez Core-a ne postoji; Core bez modula postoji
   (minimal tenant).
3. **Modul je samostalan.** Ne postoji obavezna zavisnost između
   komercijalnih modula. Sve veze su **integracije** — opcione,
   mogu se isključiti.
4. **Manifest je izvor istine.** Kom modulu šta pripada se zaključuje
   iz `src/modules/<id>/manifest.ts`. Nema hardkodovanih provera
   `if (module === "sales")` u servisima.
5. **Aditivne promene.** Postojeći modeli se ne brišu i ne
   renamuju. Nove kolone su `NULL`-able sa defaultima. Nove tabele
   dopunjavaju, ne zamenjuju.
6. **Deny-by-default.** Svaka ruta mora da prođe autorizacioni
   pipeline. Ruta koja ne proverava modul/feature je bug.

## 3. Kom modulu šta pripada

| Modul | Vlasnički koncepti | Zatečene tabele |
| --- | --- | --- |
| **Core** | Org, User, Member, Invitation, Project (osnovna polja), Building, Document, Comment, Notification, AuditLog, ProjectParty, Task (opšti), Activity, Session, ShareLink | ~25 modela |
| **Sales** | Entrance, Floor, Unit, UnitRoom, FloorPlanArea, Buyer, BuyerKycChecklist, Reservation*, Sale*, PaymentPlan*, Payment, Commission, Agency*, BuyerNotice, SaleContractTemplate, PaymentPlanTemplate*, ReservationRequest | ~35 modela |
| **Projects** | ProjectStep, ProjectStepItem, ProjectPhase, ProjectParcel, LandSellerDeal, LandDealUnitSwap, ProcessTemplate* (novi) | 6 + 4 novi |
| **Finance** | ProjectExpense, ProjectExpensePayment, FinanceBudget (novi), FinanceCostCenter (novi), FinanceCategory (novi), FinanceInvoice (novi), FinanceLoan (novi) | 2 + 5 novi |
| **Manager** | ManagedBuilding, ManagedUnit, DuesCharge, MaintenanceTicket, Assembly, ResidentAccess, Supplier, BuildingNotice ... | ~24 modela |
| **Platform** | SaaSPlan, OrganizationSubscription, Invoice (SaaS), BillingJobRun, GlobalBillingSettings ... | ~15 modela |

**Posebne napomene:**

- **Project** je Core jer i Sales i Projects i Finance rade sa
  projektom. Polja za mikrosajt i prodaju ostaju fizički na tabeli,
  ali ih **piše** samo Sales. Finance može da čita referencom.
- **ProjectParty** se promoviše u opšti registar partnera (Core).
  Finance i Projects dele isti registar.
- **ProjectExpense** je vlasnik Finance; Projects modul čita
  troškove preko ugovora (Faza 8), ne direktnog importa.
- **Agencije** su Sales (partnerski kanal). AGENCY organizacija je
  tenant koji ima aktivan **samo Sales** modul.
- **Manager** je opcioni modul za MANAGER organizacije (kao danas).

## 4. Struktura `src/modules/`

```
src/modules/
  core/
    manifest.ts
    index.ts           # eksportuje javni API (ugovori prema drugim modulima)
  sales/
    manifest.ts
    index.ts
  projects/
    manifest.ts
    index.ts
  finance/
    manifest.ts
    index.ts
  manager/
    manifest.ts
    index.ts
  contracts/           # međumodulski ugovori (interface + provider lookup)
    sales-to-finance.ts
    projects-to-finance.ts
    sales-to-projects.ts
    sales-to-manager.ts
  registry/            # runtime učitavanje svih manifesta
    index.ts
  types.ts             # defineModule(), defineFeature(), tip ModuleManifest
```

### Manifest — šta definiše

```ts
export const salesModule = defineModule({
  id: "sales",
  version: "1.0.0",
  displayName: { "sr-Latn": "Prodaja", en: "Sales" },
  description: { ... },

  // Pripadnost funkcionalnosti
  features: [
    {
      key: "sales.reservations",
      default: true,
      permissions: ["reservation.read", "reservation.manage"],
      dependsOn: [],
    },
    { key: "sales.contracts", default: true, ... },
    ...
  ],

  // Autorizacija
  apiPrefixes: ["/api/v1/sales", "/api/v1/reservations", "/api/v1/sales/*/contract"],
  pagePrefixes: ["/prodaje", "/kupci", "/rezervacije", "/uplate", "/provizije"],
  publicApiPrefixes: ["/api/v1/public/share", "/api/v1/public/reservation-requests"],

  // Permissije koje pripadaju modulu (za mapiranje → routing)
  permissions: [
    "reservation.read", "reservation.manage",
    "sale.read", "sale.manage", "sale.handover",
    "lead.read", "lead.manage",
    "payment.read", "payment.manage",
    "commission.read", "commission.manage",
    ...
  ],

  // Infrastruktura
  jobs: ["expire-reservations", "expire-reservation-requests", "due-soon-notifications", "mark-installments-overdue"],
  navigation: () => import("./navigation").then(m => m.salesNavigation),
  dashboardCards: () => import("./dashboard").then(m => m.salesDashboardCards),
  searchProviders: () => import("./search").then(m => m.salesSearchProviders),

  // Integracije koje modul nudi (kao izvor)
  outboundIntegrations: ["sales-to-finance", "sales-to-projects"],
  inboundIntegrations: [],

  // Eventi za audit / event bus
  domainEvents: ["sales.reservation.created", "sales.sale.contracted", "sales.payment.recorded", ...],
});
```

### Registry servis

`src/modules/registry/index.ts` učitava sve manifeste statički (ne
dinamički import). Pruža:

- `getModuleById(id)` — jedan manifest.
- `getAllModules()` — svi manifesti.
- `resolveModuleForPermission(perm)` — mapa pod kojim modulom je
  permisija, za autorizacioni pipeline.
- `resolveModuleForApi(pathname)` — mapa URL → modul za guard.
- `resolveModuleForPage(pathname)` — isto za stranice.

## 5. Baza — nove tabele

### `organization_module`

```prisma
model OrganizationModule {
  id                 String               @id @default(cuid())
  organizationId     String
  moduleId           String               // "sales" | "projects" | "finance" | "manager" | ...
  state              OrganizationModuleState  // ACTIVE | INACTIVE | TRIAL | SUSPENDED
  version            Int                  @default(1)
  trialEndsAt        DateTime?
  scheduledActivationAt   DateTime?
  scheduledDeactivationAt DateTime?
  activatedAt        DateTime?
  deactivatedAt      DateTime?
  config             Json                 @default("{}")  // per-org module config
  grandfathered      Boolean              @default(false)
  createdAt          DateTime             @default(now())
  updatedAt          DateTime             @updatedAt

  organization Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)

  @@unique([organizationId, moduleId])
  @@index([state])
  @@map("organization_module")
}

enum OrganizationModuleState {
  ACTIVE
  INACTIVE
  TRIAL
  SUSPENDED
}
```

### `organization_module_event`

Audit i istorija za aktivacije/deaktivacije. Nikad se ne briše.

```prisma
model OrganizationModuleEvent {
  id              String   @id @default(cuid())
  organizationId  String
  moduleId        String
  kind            String   // "activated" | "deactivated" | "trial_started" | "scheduled" | "suspended" | "grandfathered"
  previousState   String?
  newState        String
  actorUserId     String?
  reason          String?
  metadata        Json?
  effectiveAt     DateTime
  createdAt       DateTime @default(now())

  @@index([organizationId, moduleId, effectiveAt])
  @@map("organization_module_event")
}
```

### `platform_feature_flag`

Globalne vrednosti za feature. Default se čita iz manifesta; samo
izuzeci se upisuju ovde.

```prisma
model PlatformFeatureFlag {
  id          String   @id @default(cuid())
  key         String   @unique
  moduleId    String
  state       String   // "ENABLED" | "DISABLED" | "HIDDEN"
  rolloutJson Json?    // za buduće percent rollout / segmentation
  updatedByUserId String?
  updatedAt   DateTime @updatedAt
  createdAt   DateTime @default(now())

  @@index([moduleId])
  @@map("platform_feature_flag")
}
```

### `organization_feature_override`

Per-org override feature-a. Default dolazi iz manifesta + plana;
overrride samo tamo gde je potreban.

```prisma
model OrganizationFeatureOverride {
  id             String   @id @default(cuid())
  organizationId String
  featureKey     String
  state          String   // "ENABLED" | "DISABLED"
  reason         String?
  setByUserId    String?
  expiresAt      DateTime?
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  organization Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)

  @@unique([organizationId, featureKey])
  @@index([featureKey])
  @@map("organization_feature_override")
}
```

### Paketi (Faza 9)

```prisma
model PlanModule {
  planId   String
  moduleId String
  state    String  // "INCLUDED" | "ADDON" | "TRIAL"
  @@id([planId, moduleId])
  @@map("plan_module")
}

model PlanFeature {
  planId     String
  featureKey String
  state      String
  @@id([planId, featureKey])
  @@map("plan_feature")
}

model PlanLimit {
  planId     String
  resource   String   // "projects" | "units" | "members" | "agencies" | "documents_mb" | "automations" | ...
  value      Int?
  @@id([planId, resource])
  @@map("plan_limit")
}

model OrganizationLimitOverride {
  organizationId String
  resource       String
  value          Int?
  reason         String?
  setByUserId    String?
  @@id([organizationId, resource])
  @@map("organization_limit_override")
}
```

### Integracije (Faza 8)

```prisma
model OrganizationIntegration {
  id             String   @id @default(cuid())
  organizationId String
  integrationKey String   // "sales-to-finance" | "projects-to-finance" | ...
  state          String   // "ACTIVE" | "INACTIVE" | "ERROR"
  config         Json     @default("{}")
  lastSyncedAt   DateTime?
  lastErrorAt    DateTime?
  lastErrorMessage String?
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  organization Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)

  @@unique([organizationId, integrationKey])
  @@map("organization_integration")
}

model IntegrationSyncRun {
  id             String   @id @default(cuid())
  organizationId String
  integrationKey String
  startedAt      DateTime @default(now())
  finishedAt     DateTime?
  status         String   // "RUNNING" | "SUCCESS" | "FAILED"
  itemsProcessed Int      @default(0)
  itemsFailed    Int      @default(0)
  errorMessage   String?

  @@index([organizationId, integrationKey, startedAt])
  @@map("integration_sync_run")
}

model IntegrationOutbox {
  id             String   @id @default(cuid())
  organizationId String
  integrationKey String
  idempotencyKey String   // uniqueness contract: (org, source, type, id)
  sourceModule   String
  targetModule   String
  payload        Json
  state          String   // "PENDING" | "SUCCEEDED" | "FAILED" | "SKIPPED"
  attempts       Int      @default(0)
  lastAttemptAt  DateTime?
  nextAttemptAt  DateTime?
  errorMessage   String?
  createdAt      DateTime @default(now())

  @@unique([organizationId, integrationKey, idempotencyKey])
  @@index([state, nextAttemptAt])
  @@map("integration_outbox")
}
```

## 6. Autorizacioni pipeline

```mermaid
flowchart LR
  Req[HTTP zahtev] --> S[Sesija]
  S --> M[Clanstvo]
  M --> O[Status organizacije]
  O --> Mod[Status modula<br/>organization_module]
  Mod --> F[Feature state<br/>flag + override + plan]
  F --> P[Uloga + permisija<br/>uklj. override]
  P --> R[Vlasnistvo resursa<br/>tenant id check]
  R --> L[Limit<br/>samo za create]
  L --> Ok[Dozvoljeno]

  Mod -. Inactive .-> Err402[MODULE_INACTIVE 403]
  F -. Disabled .-> Err403[FEATURE_DISABLED 403]
  L -. Over .-> Err409[QUOTA_EXCEEDED 409]
```

### Rezolucija stanja modula

```ts
function resolveEffectiveModuleState(
  org: OrganizationContext,
  moduleId: string,
  now: Date = new Date(),
): "ACTIVE" | "INACTIVE" {
  const row = org.modules.get(moduleId);
  if (!row) return "INACTIVE";

  // Schedule-aware (bez cron-a)
  if (row.scheduledActivationAt && now < row.scheduledActivationAt) return "INACTIVE";
  if (row.scheduledDeactivationAt && now >= row.scheduledDeactivationAt) return "INACTIVE";

  if (row.state === "ACTIVE") return "ACTIVE";
  if (row.state === "TRIAL") {
    if (row.trialEndsAt && now >= row.trialEndsAt) return "INACTIVE";
    return "ACTIVE";
  }
  return "INACTIVE"; // INACTIVE | SUSPENDED
}
```

### Rezolucija feature state-a

```ts
function resolveFeatureState(
  org: OrganizationContext,
  featureKey: string,
): "ENABLED" | "DISABLED" {
  // 1. Globalno (platform_feature_flag) — kill switch
  const global = org.globalFlags.get(featureKey);
  if (global === "DISABLED" || global === "HIDDEN") return "DISABLED";

  // 2. Per-org override (ima prioritet nad planom)
  const override = org.featureOverrides.get(featureKey);
  if (override) {
    if (override.expiresAt && new Date() >= override.expiresAt) {
      // ignoriši istekao override
    } else {
      return override.state;
    }
  }

  // 3. Plan feature state
  const plan = org.planFeatures.get(featureKey);
  if (plan) return plan;

  // 4. Manifest default
  return manifest.features.find(f => f.key === featureKey)?.default ? "ENABLED" : "DISABLED";
}
```

## 7. `shadow | enforce | off` režim

`PlatformSecuritySettings` dobija novo polje `moduleAuthzMode`:

- `off` — stari režim, nijedna modul/feature provera. Samo za
  emergency rollback.
- `shadow` — provera se izvršava, ali se greške samo beleže u
  `audit_log` sa akcijom `authz.shadow_deny`. Podrazumevano prvih
  7 dana posle rollout-a Faze 3.
- `enforce` — provera vraća 403. Ciljno stanje.

Super Admin može prebaciti u sva tri stanja iz Platform Admin → Security.

## 8. Granice i deny-by-default

- **ESLint boundary pravilo:** fajl u `src/modules/sales/**` ne sme
  da uvozi iz `src/modules/projects/**`, `src/modules/finance/**`,
  `src/modules/manager/**`. Smeti su samo Core (`src/modules/core/**`),
  sebe i ugovori (`src/modules/contracts/**`).
- **Deny-by-default:** ruta koja nije mapirana na modul u manifestu
  i nije u `publicRoutes` listi pada na test gde manifest-coverage
  test padne — build se ne dozvoljava.

## 9. Posebni slučajevi

- **Share link / javna token ruta:** modul mora biti aktivan da bi
  javna ruta vratila podatke. INACTIVE modul → 404, ne 403 (da ne
  izlažemo info spoljnim posetiocima).
- **Export:** vraća 403 ako je modul INACTIVE, čak i ako format fajla
  (CSV/XLSX) ne otkriva šta se eksportuje.
- **Super Admin:** uvek može da pristupi svim podacima, ali Impact
  Preview prikazuje šta će biti nedostupno tenantu posle izmene.
- **Grandfathered režim:** postojeća investitorska org dobija sve
  module `ACTIVE` sa `grandfathered: true`, i zadržava feature set
  koji je koristila pre modularizacije. Nove funkcije ulaze prema
  paketu.

## 10. Granice modula i buduće širenje

- **Dodavanje novog modula** = dodati `src/modules/<id>/manifest.ts`,
  tabele specifične za modul (sa `organizationId`), seed u `plan_*`
  tabele za pakete, i opciono ugovor sa postojećim modulima.
- **Core ne sme da naraste** pravilom: Core ima tačno one modele koji
  se **koriste od strane ≥ 2 modula** i nemaju domen-specifičnu
  logiku. `Project` ispunjava uslov; `Buyer` ne (samo Sales).
