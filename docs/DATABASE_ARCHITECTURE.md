# Database arhitektura — modularni sloj

Postojeća baza (109 modela, 48 migracija, sve aditivno) se zadržava.
Modularizacija dodaje **nove tabele** i **nove kolone na postojeće
tabele** (sve `NULL`-able sa defaults). Ni jedna tabela se ne briše,
ni jedna kolona se ne renamuje.

## 1. Konvencije (preuzete iz postojećeg koda)

- `cuid()` za `id` (osim tabela koje better-auth generiše iz koda).
- `@@map("snake_case")` za ime tabele; camelCase imena kolona (bez
  `@map` per polju).
- `createdAt DateTime @default(now())` i `updatedAt DateTime @updatedAt`
  — konzistentno sa postojećim modelima.
- `version Int @default(0)` za tabele sa cross-modul mutacijama.
- Novac uvek `Decimal @db.Decimal(14, 2)` (ili `(16, 2)` za
  projektne iznose, u skladu sa postojećim).
- `organizationId` FK na svakoj tenant-scoped tabeli.
- `onDelete: Cascade` samo do `Organization`; na Project i ispod
  koristimo `SetNull` ili `Restrict` prema poslovnim pravilima.
- Enum vrednosti su `UPPER_SNAKE_CASE`.

## 2. Nove tabele po fazama

### Faza 2 — Core registry

- `organization_module`
- `organization_module_event`
- `platform_feature_flag`
- `organization_feature_override`

### Faza 6 — Project templates

- `process_template`
- `process_template_phase`
- `process_template_step`
- `process_template_step_item`
- `process_template_dependency`

Mapiranje postojećih redova:

- Postojeći `ProjectStep.templateKey` ostaje nepromenjen. Dodaje se
  `ProjectStep.processTemplateStepId String?` (nullable FK). Za
  postojeće projekte je `null`; novi projekti dobijaju popunjen
  FK.
- Isto za `ProjectPhase.phaseKey` → dodaje se
  `ProjectPhase.processTemplatePhaseId String?`.
- `ProcessTemplate` sa kodom `system-default-v1` seeduje se sa
  identičnim `templateKey` vrednostima iz
  `src/lib/projects/process-template.ts`.

Zavisnosti (DAG):

```prisma
model ProcessTemplateDependency {
  id              String @id @default(cuid())
  templateId      String
  dependentStepId String
  prerequisiteStepId String
  kind            String // "BLOCKS" | "WARNS"
  @@unique([dependentStepId, prerequisiteStepId])
  @@index([templateId])
}
```

### Faza 6 — Projects defekti i prilagođeno

- `project_defect` (sa statusom, prioritetom, nosiocem, rokovima)
- `project_custom_field_definition`
- `project_custom_field_value`

### Faza 7 — Finance proširenja

Nove kolone na `project_expense`:

```prisma
model ProjectExpense {
  // ... postojeća polja
  plannedAmount     Decimal? @db.Decimal(16, 2)
  plannedDate       DateTime? @db.Date
  netAmount         Decimal? @db.Decimal(16, 2)
  vatAmount         Decimal? @db.Decimal(16, 2)
  vatRate           Decimal? @db.Decimal(5, 2)
  approvalStatus    String   @default("DRAFT") // DRAFT | SUBMITTED | APPROVED | PAID | REJECTED
  approvedByUserId  String?
  approvedAt        DateTime?
  rejectionReason   String?
  costCenterId      String?
  financeCategoryId String? // soft-link to FinanceCategory
  version           Int      @default(0)
}
```

Sve kolone su `NULL`-able da postojeći redovi funkcionišu bez
backfill-a. `approvalStatus` ima `DRAFT` default — stari redovi
automatski ulaze kao "nije uspostavljen approval tok" i ne pojavljuju
se u Approval Queue.

Nove tabele:

- `finance_category` (sa parent_id za hijerarhiju, sort order, is_system)
- `finance_cost_center` (code, name, parent_id, archived_at)
- `finance_budget` (po projektu, mesecu, kategoriji ili fazi;
  snapshot ili živ)
- `finance_budget_line`
- `finance_invoice` (tenant → spoljašnji svet; polja za SEF i IPS QR)
- `finance_invoice_item`
- `finance_obligation` (opšti payable/receivable linking)
- `finance_loan`
- `finance_loan_installment`

### Faza 8 — Integracije

- `organization_integration`
- `integration_sync_run`
- `integration_outbox`

### Faza 9 — Paketi

- `plan_module`
- `plan_feature`
- `plan_limit`
- `organization_limit_override`

## 3. Nove kolone na postojećim tabelama

### `organization` / `organization_profile` — Faza 2

Bez novih kolona! Modularna svojstva ostaju u `organization_module`
sa `organizationId` FK. Razlog: izbegavamo napuhavanje tabele
organizacije i zadržavamo postojeće better-auth integracije netaknutim.

### `platform_security_settings` — Faza 3

```prisma
model PlatformSecuritySettings {
  // ... postojeća polja
  moduleAuthzMode String @default("shadow") // off | shadow | enforce
}
```

### `project_step` + `project_phase` — Faza 6

Nullable FK ka template tabelama (kao gore).

### `saas_plan` — Faza 9

Nove kolone za `audience` više ostaju tamo gde jesu; nove tabele
`plan_module`, `plan_feature`, `plan_limit` pokrivaju ostalo.
Legacy kolone `maxActiveProjects`, `maxUnits`, itd. ostaju, ali ih
Faza 9 migrira u `plan_limit` sa `is_legacy_migrated: true`
markerom u `plan_limit.notes` (ili se čitaju kao fallback).

## 4. Indeksi

Svi novi indeksi su složeni oko `organizationId` + najčešći filter,
u skladu sa postojećim obrascima:

- `organization_module(organizationId, moduleId)` — UNIQUE.
- `organization_module(state)` — za Super Admin pregled.
- `organization_module_event(organizationId, moduleId, effectiveAt DESC)`.
- `organization_feature_override(organizationId, featureKey)` —
  UNIQUE.
- `integration_outbox(state, nextAttemptAt)` — radnikov upit.
- `integration_outbox(organizationId, integrationKey, idempotencyKey)`
  — UNIQUE (idempotentnost).
- `finance_budget(organizationId, projectId, financeCategoryId, periodStart)`.

## 5. Encryption (nasleđeno iz postojećeg)

Nove tabele sa PII poljima (nema takvih u ovoj migraciji) koriste
isti dual-write obrazac: `*Enc String?`, `*Hash String?`, sa
`@@index([organizationId, fieldHash], map: ...)`. Trenutno nijedna
nova tabela ne uvodi PII.

## 6. Shema snapshot posle svih faza (projekcija)

| Nove tabele | Broj | Dodate u fazi |
| --- | --- | --- |
| Module/feature registry | 4 | Faza 2 |
| Process templates | 5 | Faza 6 |
| Project defekti + custom fields | 3 | Faza 6 |
| Finance | 9 | Faza 7 |
| Integracije | 3 | Faza 8 |
| Paketi | 4 | Faza 9 |
| **Ukupno** | **28** | |

Posle svih faza baza ima oko **137 tabela** (109 postojeće + 28 nove),
sa 10 novih enum-a. Sve migracije su aditivne.

## 7. Backfill strategija

Svi backfill-ovi su **idempotentni** i imaju dry-run opciju:

### `backfill-organization-modules`

Za svaku `Organization`:

1. Izračunaj `moduleSet` na osnovu `OrganizationProfile.type`:
   - `INVESTOR` → `[sales, projects, finance]` (grandfathered)
   - `AGENCY` → `[sales]`
   - `MANAGER` → `[manager]`
2. Za svaki modul upiši `OrganizationModule`:
   ```ts
   upsert({
     where: { organizationId_moduleId },
     update: {}, // ne menjaj postojeće
     create: {
       organizationId, moduleId,
       state: "ACTIVE",
       grandfathered: true,
       activatedAt: new Date(),
     }
   });
   ```
3. Upiši `OrganizationModuleEvent` sa `kind: "grandfathered"`.
4. Dry-run ispisuje šta bi se dogodilo i izlazi.

### `backfill-plan-defaults` (Faza 9)

Za svaki postojeći `SaaSPlan`:

1. Mapiraj legacy limite (`maxActiveProjects`, itd.) u `plan_limit`
   redove.
2. Mapiraj implicitne module (manager plan → `plan_module(plan, manager)`).
3. Features iz manifesta se **ne** upisuju — default iz manifesta
   važi dok operater ne nadjača.

## 8. Konvencije za nove kolone

- Ime: camelCase, konzistentno sa postojećim.
- Opis: komentar iznad kolone u šemi (`///` doc), objašnjava
  **zašto** postoji.
- `NULL`-able osim ako `default()` ima smisla.
- Novi enum-i su nazvani sa prefix-om modula: `FinanceApprovalStatus`,
  `ProcessTemplateDependencyKind`, `OrganizationModuleState`.

## 9. Rollout migracija

Svaka migracija ide u svom fajlu po Prisma konvenciji:

```
prisma/migrations/
  20270115090000_module_registry/
  20270115100000_platform_feature_flag/
  20270120090000_process_templates/
  20270125100000_finance_expansions/
  20270128090000_integration_outbox/
  20270130100000_plan_module_tables/
```

Datum je placeholder — generiše se kada se migracija kreira. Svaki
`migration.sql` prolazi review pre merge-a u main.

## 10. Testiranje migracija

- Lokalno: `docker-compose -f docker-compose.dev.yml up -d`, zatim
  `pnpm prisma migrate dev --name <name>` protiv `.env.local.docker`.
- Staging: kopija demo baze u side VPS Docker Postgres, `prisma
  migrate deploy` pa smoke test.
- Produkcija: samo posle backup verify + staging prolaza + manuelno
  pokretanje (ne iz CI).
