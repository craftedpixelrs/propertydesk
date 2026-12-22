# Implementation Changelog — PropertyDesk Modular Platform

Ovaj dokument prati kompletnu transformaciju PropertyDesk-a iz
jednonamenskog sistema za prodaju nekretnina u modularnu SaaS platformu
sa tri komercijalna modula (Sales, Projects, Finance) + Core + postojeći
Manager modul. Rad je izveden po 13 faza (0–12) na grani
`feat/modular-platform` bez destruktivnih migracija.

Svaki commit u lancu nosi `[skip-prod-app]` tag — nijedan deploy nije
automatski išao u produkciju; pokretanje stvarne migracije ostaje
zasebna odluka.

## Faza 0 — Audit i baseline

**Ciljevi:**
- Grana `feat/modular-platform`, lokalni Postgres u Dockeru.
- Baseline (`lint`, `typecheck`, testovi, build).

**Dokumentacija:**
- [docs/PROPERTYDESK_CURRENT_STATE.md](./PROPERTYDESK_CURRENT_STATE.md)
- [docs/GAP_ANALYSIS.md](./GAP_ANALYSIS.md)

**Rezultat:** 704 testa zelena, `pnpm lint` 0 upozorenja, `tsc` 0 grešaka.

## Faza 1 — Arhitektonska dokumentacija

**Ciljevi:** Pisati pre koda — 6 dokumenata koji definišu pravila igre.

**Dokumentacija:**
- [docs/MODULAR_ARCHITECTURE.md](./MODULAR_ARCHITECTURE.md)
- [docs/DATA_OWNERSHIP.md](./DATA_OWNERSHIP.md)
- [docs/DATABASE_ARCHITECTURE.md](./DATABASE_ARCHITECTURE.md)
- [docs/MIGRATION_PLAN.md](./MIGRATION_PLAN.md)
- [docs/ROLLBACK_PLAN.md](./ROLLBACK_PLAN.md)
- [docs/IMPLEMENTATION_ROADMAP.md](./IMPLEMENTATION_ROADMAP.md)

## Faza 2 — Core module registry

**Ciljevi:**
- `src/modules/` manifesti (defineModule pattern).
- Tabele modula (`organization_module`) i istorije
  (`module_state_event`).
- Servis efektivnog stanja (`resolveEffectiveModuleState`) sa pravilima
  za TRIAL, SCHEDULED_ACTIVATION, SCHEDULED_DEACTIVATION.
- Idempotentan backfill sa dry-run izveštajem.
- ESLint granice da moduli ne zavise jedan od drugog.

**Dokumentacija:**
- [docs/MODULE_REGISTRY.md](./MODULE_REGISTRY.md)

**Ključni fajlovi:**
- `src/modules/registry/index.ts`, `src/modules/registry/define.ts`
- `src/server/services/modules/module-state.service.ts`
- `prisma/scripts/backfill-modules.ts`

**Rezultat:** 718 testova.

## Faza 3 — Feature registry + authz pipeline

**Ciljevi:**
- Feature Registry iz manifesta.
- Pipeline u `requirePermission` sa deny-by-default.
- Shadow / enforce / off režim (`moduleAuthzMode`).
- Test manifesta ruta (`route-coverage.test.ts`).

**Dokumentacija:**
- [docs/FEATURE_REGISTRY.md](./FEATURE_REGISTRY.md)
- [docs/PERMISSION_MATRIX.md](./PERMISSION_MATRIX.md)

**Rezultat:** 720 testova.

## Faza 4 — Sales modul

**Ciljevi:** Mapiranje postojećeg koda u Sales modul (prodaje, kupci,
rezervacije, uplate, javne rute).

**Rezultat:** 720 testova, Sales dashboard, ispravke rezervacija i uplata.

## Faza 5 — Super Admin

**Ciljevi:** 8 tabova na stranici organizacije — moduli, funkcionalnosti,
aktivnost, pretplata, limiti, integracije, korisnici, impact preview.

**Ključni fajlovi:**
- `src/app/(dashboard)/administracija/organizacije/[id]/{moduli,funkcionalnosti,aktivnost,pretplata,limiti,integracije,korisnici}/page.tsx`

**Rezultat:** 720 testova.

## Faza 6 — Projects modul

**Ciljevi:**
- Šabloni projekta (`ProjectTemplate`, seed sistemskog šablona).
- Zavisnosti između koraka (FINISH_TO_START/START_TO_START/
  FINISH_TO_FINISH/START_TO_FINISH) sa automatskom detekcijom ciklusa.
- Učesnici, prilagođena polja, nedostaci (punch list), automatizacije,
  verzije dokumenata.
- Timeline prikaz (tabularni, Gantt dolazi kasnije).

**Dokumentacija:**
- [docs/PROJECTS_MODULE.md](./PROJECTS_MODULE.md)

**Ključni fajlovi:**
- `src/server/services/projects/{templates,dependencies,participants,custom-fields,defects,automations,document-versions}.service.ts`
- `prisma/migrations/20270215000000_projects_module/migration.sql`

**Rezultat:** 725 testova (+5 za cycle detection).

## Faza 7 — Finance modul

**Ciljevi:**
- Proširenje knjige troškova — `FinanceCategory` sa `legacyEnum`
  mapiranjem na `ProjectExpenseCategory`.
- Budžeti, troškovni centri, izlazne fakture, obaveze, potraživanja,
  krediti, cashflow (plan vs actual).
- **Pravilo valuta:** NIKAD ne saberi različite valute — grupby po
  currency.
- **Nije fiskalni računovodstveni sistem** — dokumentovano eksplicitno.

**Dokumentacija:**
- [docs/FINANCE_MODULE.md](./FINANCE_MODULE.md)

**Ključni fajlovi:**
- `src/server/services/finance/{categories,budgets,invoices,obligations,loans,cashflow}.service.ts`
- `prisma/migrations/20270315000000_finance_module/migration.sql`

**Rezultat:** 728 testova (+3 za currency grouping).

## Faza 8 — Integracije između modula

**Ciljevi:**
- Stabilni ugovori (`CONTRACTS` konstante).
- Outbox pattern sa idempotencijom (`idempotencyKey UNIQUE`) i
  exponential backoff retry-jem.
- `reconcileAfterReactivation` — SKIPPED → PENDING kad se modul reaktivira.
- Integration Management panel u Super Admin-u.
- Handler-i se registruju u runtime-u kroz `bootstrap-handlers.ts`.
- Cron `drain-module-outbox`.

**Dokumentacija:**
- [docs/INTEGRATION_ARCHITECTURE.md](./INTEGRATION_ARCHITECTURE.md)

**Ključni fajlovi:**
- `src/server/services/integrations/{contracts,handler-registry,outbox.service,bootstrap-handlers}.ts`
- `prisma/migrations/20270415000000_module_outbox/migration.sql`
- Wiring: `sales/payments.service.recordPayment` i
  `projects/expenses.service.addExpensePayment` publikuju događaje.

**Rezultat:** 735 testova (+7 za outbox: idempotency, retry, skip,
reconcile).

## Faza 9 — Paketi i limiti kao podaci

**Ciljevi:**
- `SaaSPlanKind` enum (STANDARD / CUSTOM / PILOT / TRIAL).
- Generički `assertLimit` sa limitima iz `features.limits.*`.
- Uklanjanje hardkodovanih plan šifara — `features.whiteLabel` je
  primarni izvor istine, legacy `code === "growth"|"scale"` fallback
  ostaje do Faze 12 cleanup-a (nije uklonjen, da se ne menja produkciono
  ponašanje bez migracije seed-ova).

**Dokumentacija:**
- [docs/SUBSCRIPTION_ARCHITECTURE.md](./SUBSCRIPTION_ARCHITECTURE.md)

**Ključni fajlovi:**
- `src/server/services/plans/plan-features.ts` — `planHasFeature`,
  `getPlanLimit`, `getPlanFeatureValue`
- `src/server/services/quotas.service.ts` — `assertLimit`
- `prisma/migrations/20270501000000_saas_plan_kind/migration.sql`

**Rezultat:** 748 testova (+13 za plan-features).

## Faza 10 — UI reorganizacija

**Ciljevi:**
- Mount-uj `Toaster` (sonner) — do sada su pozivi `toast(...)` ćutali.
- Module Switcher u sidebar-u, povezan sa manifest navigacijom i
  efektivnim modul state-om.
- Breadcrumbs iz pathname-a sa srpskim rečnikom.
- Loading / Error boundaries za `(dashboard)`.
- Zajednički tab bar za stranicu projekta (Pregled / Tok / Jedinice /
  Timeline / Nedostaci).

**Dokumentacija:**
- [docs/UI_REORG_PLAN.md](./UI_REORG_PLAN.md)

**Ključni fajlovi:**
- `src/components/app/{module-switcher,breadcrumbs,providers}.tsx`
- `src/server/services/modules/nav.service.ts`
- `src/features/projects/project-tabs.tsx`
- `src/app/(dashboard)/{layout,loading,error}.tsx`
- `src/app/(dashboard)/projekti/[id]/layout.tsx`

**Napomena:** rad je namerno aditivan; dubina (globalni Overview po
modulima, kompletna migracija `navigation.ts` na manifest-driven)
dokumentovana u `UI_REORG_PLAN.md` kao TODO post-Faza 10.

## Faza 11 — Migration testing

**Ciljevi:**
- Matrica 8 kombinacija (Sales × Projects × Finance ON/OFF).
- Testovi za trial, scheduling, aktivaciju/deaktivaciju/reaktivaciju.
- Testovi izolacije tenanta (organizationId u svakom `where`/`data`).
- Playwright smoke za Faza 10 UI (Toaster mount).
- Postupak probe migracije na kopiji produkcije (dokumentovano).

**Dokumentacija:**
- [docs/TESTING_REPORT.md](./TESTING_REPORT.md)

**Ključni fajlovi:**
- `src/tests/modules/module-matrix.test.ts` (16 testova)
- `src/tests/modules/tenant-isolation.test.ts` (6 testova)
- `e2e/module-switcher.spec.ts`

**Rezultat:** 770 testova (+22).

## Faza 12 — Završna dokumentacija

**Ciljevi:**
- `IMPLEMENTATION_CHANGELOG.md` (ovaj dokument).
- Pregled i cross-reference starijih dokumenata.

**Dokumentacija:**
- Ovaj fajl.

## Snapshot na kraju

| Kategorija | Pre | Posle |
|---|---|---|
| Testovi | 704 | 770 (+66) |
| Test fajlovi | ~105 | 115 (+10) |
| Modularni manifesti | 0 | 5 (core/sales/projects/finance/manager) |
| Prisma migracije (Faze 6–11) | 0 | 4 (projects, finance, outbox, plan kind) |
| Novih servisa | 0 | ~20 (integrations, finance, projects, plans, nav) |
| Novih Super Admin stranica | 1 | 8 (moduli, funkcionalnosti, aktivnost, pretplata, limiti, integracije, korisnici, planovi) |
| Novih feature flag-ova | 0 | 10+ u `KNOWN_PLAN_FEATURES` |
| Dokumentacije | ~35 | 51 (+16 novih MD fajlova) |

## Šta NIJE promenjeno

- **Produkciona baza** — svaka migracija je dodata ali nije deploy-ovana
  na produkcioni server (po direktivi, nema push-a na `main` bez
  user-ovog eksplicitnog odobrenja).
- **Tech stack** — Next.js 16, Prisma 7, better-auth, PostgreSQL ostaju.
- **Postojeća UI arhitektura** — stranice nisu prepisivane, samo su
  dodati novi tab bar-ovi, Module Switcher, loading/error granice.
- **Billing ponašanje** — `agency-partner` i `white-label`
  hardkodovi su markirani za uklanjanje u Fazi 12 ali ostaju da ne
  promene produkciono ponašanje bez seed migracije.

## Šta se preporučuje kao sledeći korak

1. **Deploy na staging** (ne main) uz `[skip-prod-app]` tag i validacija
   migracija nad kopijom produkcije po
   [docs/TESTING_REPORT.md](./TESTING_REPORT.md) §6.
2. **Seed data pre deploy-a** za postojeće organizacije:
   - Backfill `organization_module` redova sa postojećim modul kombinacijama.
   - Default `features = {}` na svim `SaaSPlan` redovima (eksplicitno
     `features.whiteLabel = true` na Growth/Scale planovima).
3. **Pokretanje e2e** nad staging-om (`pnpm exec playwright test`).
4. **Pregled sa korisnikom** → tek onda merge u `main`.
5. **Post-merge:**
   - Ukloni legacy `code === "growth"|"scale"` fallback u
     `src/lib/billing/white-label.ts`.
   - Ukloni `AGENCY_PARTNER_PLAN_CODE = "partner"` i zameni ga
     `plan.features.agencyPartner = true` flagovanjem.
   - Migriraj `src/components/app/navigation.ts` da se generiše iz
     manifesta umesto da se održava ručno.

## Grana i commits

Branch: `feat/modular-platform`

Lista Faza → commit (poslednji commit po fazi):

```powershell
git log --oneline feat/modular-platform ^main
```

Svaki commit je atomičan za jednu fazu i nosi `[skip-prod-app]` tag.
