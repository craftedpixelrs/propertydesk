# Implementation Roadmap

Mapa svih 13 faza sa konkretnim zadacima, fajlovima i acceptance
kriterijumima. Detaljnije razrade po fazi su u pratećim dokumentima
(`MODULAR_ARCHITECTURE.md`, `DATA_OWNERSHIP.md`, `MIGRATION_PLAN.md`,
`ROLLBACK_PLAN.md`).

## Opšti principi

- **Grana:** `feat/modular-platform` → merge u `main` samo posle
  svake faze, posle verify-a.
- **Tag:** `[skip-prod-app]` ostaje u commit poruci dok se faza ne
  verifikuje i spremi za rollout. U ovom projektu, ni jedan commit
  ne ide bez tag-a dok ne dobijem potvrdu za produkciju.
- **Posle svake faze:** `pnpm lint`, `pnpm typecheck`, `pnpm test`,
  dokumentacija update, commit po logičkim celinama.
- **Bez diraonja postojećih testova** osim kad bug popravka traži
  ispravku. Ukupan broj prolaznih testova raste po fazama.

## Faza 0 — Audit i GAP ✅

**Status:** Završena (commit `b509204`).

- Grana napravljena.
- Baseline: lint 0, typecheck 0, 704 testa prolazi.
- `docs/PROPERTYDESK_CURRENT_STATE.md`, `docs/GAP_ANALYSIS.md`,
  `docker-compose.dev.yml`.

## Faza 1 — Arhitektura i vlasništvo ⏳

**Status:** U toku.

- `docs/MODULAR_ARCHITECTURE.md` — pogled na module, manifest,
  pipeline.
- `docs/DATA_OWNERSHIP.md` — tko piše tko čita, deaktivacija,
  reaktivacija.
- `docs/DATABASE_ARCHITECTURE.md` — nove tabele, backfill, konvencije.
- `docs/MIGRATION_PLAN.md` — redosled migracija, expand-contract,
  staging verifikacija.
- `docs/ROLLBACK_PLAN.md` — nivoi rollback-a, decision tree.
- `docs/IMPLEMENTATION_ROADMAP.md` — ovaj dokument.

**Acceptance:** sva šest dokumenata napisana, reviewed, commit.

## Faza 2 — Core i Module Registry

**Cilj:** infrastruktura za module bez promene ponašanja aplikacije.

**Zadaci:**

1. `src/modules/types.ts` — `defineModule`, `defineFeature`,
   tipovi `ModuleManifest`, `FeatureDefinition`.
2. `src/modules/{core,sales,projects,finance,manager}/manifest.ts`
   — manifesti sa trenutno važećim ključevima (iz audita).
3. `src/modules/registry/index.ts` — statičko učitavanje,
   `resolveModuleForPermission`, `resolveModuleForApi`,
   `resolveModuleForPage`.
4. Prisma modeli `OrganizationModule`, `OrganizationModuleEvent`,
   `PlatformFeatureFlag`, `OrganizationFeatureOverride`.
5. Migracija `20270115_module_registry` + idempotentan backfill
   skripta.
6. Servis `src/server/services/modules/module-state.service.ts`:
   - `getOrganizationModules(orgId)`
   - `resolveEffectiveModuleState(orgId, moduleId, now)` sa
     scheduling logikom.
   - `activateModule`, `deactivateModule`, `suspendModule`,
     `startTrial`, `scheduleActivation`, `scheduleDeactivation`.
7. ESLint boundary pravilo:
   `eslint-plugin-boundaries` ili custom rule u `eslint.config.mjs`.
   **Uključi i TypeScript fajlove** (ispravka audit nalaza T7).
8. `docs/MODULE_REGISTRY.md` sa spiskom modula i primerom manifesta.

**Acceptance:**

- Novi lint prolazi, 704 postojeća testa prolaze.
- `backfill-organization-modules` dry-run ispisuje očekivan JSON.
- Nijedan servis ne čita `OrganizationModule` još uvek (koristi se
  iz Faze 3).

## Faza 3 — Feature Registry i autorizacija

**Cilj:** pipeline sa `shadow/enforce/off` režimom + bezbednosne
ispravke.

**Zadaci:**

1. Proširiti `src/server/permissions/require.ts`:
   - Dodati parametre: opcioni modul/feature override.
   - U pipeline: posle organization status check, dodati module
     state check (koristi `resolveModuleForPermission` iz manifesta).
   - Posle toga, feature state check.
   - Koraci se izvršavaju u skladu sa `moduleAuthzMode`:
     - `off` → preskače se.
     - `shadow` → izračuna, upiše `audit_log` ako bi odbio, ali
       **ne odbija**.
     - `enforce` → odbija sa `MODULE_INACTIVE` ili
       `FEATURE_DISABLED`.
2. Novi `AuthError` kodovi: `MODULE_INACTIVE`, `FEATURE_DISABLED`.
3. Test manifesta-ruta: `src/tests/modules/route-coverage.test.ts`
   prolazi kroz svaki `route.ts` i proverava da je ili mapiran na
   modul sa guard-om (kroz permission), ili na eksplicitnoj listi
   javnih ruta (`publicRoutes.ts`).
4. Integracioni testovi nad pravim Postgres-om:
   - `vitest.integration.config.ts` + `src/tests/integration/**`.
   - CI matrix: unit + integration.
   - Prvi scenario: `deactivated member throws`, tenant isolation,
     module gating.
5. **Bezbednosne ispravke:**
   - C4 (deaktivirani član): u `session.ts`, provera
     `User.deactivatedAt` i `Member` postoji. Audit log.
   - C8 (unvalidated foreign IDs): wrap servisa `createTask`,
     `createMaintenanceTicket`, `uploadDocument` da provere da
     entityId pripada istoj org.
   - A3 (MANAGER tip organizacije): proširi zod šemu u
     `src/app/api/v1/platform/organizations/route.ts` i
     `[id]/route.ts`.
   - Detaljne stranice bez permisije (iz audita): `prodaje/[id]`,
     `kupci/[id]`, `jedinice/[id]`, `projekti/[id]`, itd. —
     dodati `requireTenantPage` sa `project.read` / `sale.read` /
     `lead.read`.
   - Better-auth organization endpoint bypass: dodati middleware
     koji intercept-uje `/api/auth/organization/invite-member`,
     `update-member-role`, `remove-member` i rutira kroz
     servise sa pravilnom quota i role-per-type kontrolom.
6. `docs/FEATURE_REGISTRY.md`, `docs/PERMISSION_MATRIX.md`.

**Acceptance:**

- `moduleAuthzMode = "shadow"` default, 704+ testa prolazi.
- Novi integracioni testovi (minimum 20) prolaze.
- U CI, novi `integration` job prolazi uz pokrenut Docker Postgres
  (ili GitHub-ova service container).
- Deaktiviran član dobija 403 u testu.

## Faza 4 — Sales modul

**Cilj:** reorganizacija Sales koda bez menjanja ponašanja +
ispravke bagova.

**Zadaci:**

1. `src/modules/sales/manifest.ts` kompletiran sa svim feature-ima
   iz audit matrice.
2. Route grupa `src/app/(sales)/` **se ne uvodi** — URL-ovi
   ostaju isti. Umesto toga:
   - `src/app/(dashboard)/layout.tsx` dobija parent guard za
     module state (već radi preko pipeline-a).
   - Postojeće stranice ostaju gde su.
3. Sales dashboard komponente (postojeći kod u
   `src/app/(dashboard)/dashboard/page.tsx:280-568`) se izoluju
   u `src/modules/sales/dashboard/` kao pozivane komponente iz
   manifesta.
4. Javne rute (`/p/[token]`, `/p/kupac/[token]`, `/p/projekat/[slug]`,
   `/p/r/[code]`) dobijaju wrap koji vraća 404 ako je Sales
   INACTIVE za vlasnički org.
5. **Ispravke:**
   - S9: `createReservationRequest` postaje atomic (jedan
     `$transaction`); REQUESTED dobija `expiresAt` + job koji ih
     ističe.
   - S12: `createSale(reservationId)` CONVERTS rezervaciju u
     istoj transakciji.
   - S13: `recordPayment` dobija `idempotencyKey` parametar
     (opcioni za backward kompatibilnost); overpayment check
     koristi `SELECT ... FOR UPDATE` lock na sale redu.

**Acceptance:**

- Dashboard i dalje prikazuje iste widgete.
- Novi testovi za S9, S12, S13 prolaze.
- Manual e2e: full tok kupac → rezervacija → ugovor → uplata.
- Kad Sales modul UKINEM za test org, sve `/prodaje/*` rute
  vraćaju 403 i navigacija je skrivena.

## Faza 5 — Super Admin

**Cilj:** per-organization stranica sa 8 tabova + Impact Preview +
MANAGER tip ispravka.

**Zadaci:**

1. `src/app/(dashboard)/administracija/organizacije/[id]/layout.tsx`
   sa tabnavom: Overview, Modules, Features, Subscription, Usage
   & Limits, Integrations, Users & Permissions, Activity Log.
2. Overview tab = postojeća forma + agency verification + billing
   link (ne menjamo content, samo wrap-ujemo).
3. Modules tab: lista modula iz manifesta + per-org state (ACTIVE/
   INACTIVE/TRIAL/SUSPENDED) sa akcijama; Impact Preview pre
   svake deaktivacije.
4. Features tab: dropdown modul, lista feature-a, per-org override
   control.
5. Subscription tab = `naplata/page.tsx` sadržaj.
6. Usage & Limits tab: `loadQuotaSnapshot` + mogući per-org limit
   override (Faza 9).
7. Integrations tab: lista integracija iz manifesta + state
   kontrole (Faza 8).
8. Users & Permissions tab: lista članova organizacije (super
   admin view) + role editor link.
9. Activity Log tab: filtrirani audit log sa `organizationId`
   filter-om pre-set.
10. Impact Preview helper:
    - `src/server/services/modules/impact-preview.service.ts`
    - Vrati: koje funkcije će biti nedostupne, koje integracije
      se pauziraju, koje automatizacije se zaustavljaju, kakav je
      data preservation profil.
11. **Ispravka A3:** Allow `MANAGER` u zod šemi, filterima na
    organizacijskoj listi, `korisnici/page.tsx` filtrima.

**Acceptance:**

- Svaka od 8 tabova se renderuje za postojeću test organizaciju.
- Deaktivacija modula pokreće Impact Preview sa non-trivial
  listama.
- Kreiranje `MANAGER` organizacije uspeva.

## Faza 6 — Projects modul

**Cilj:** dinamički šabloni, zavisnosti, Gantt, kanban, calendar,
milestones, nedostaci.

**Zadaci:**

1. Nove tabele (`ProcessTemplate*`, `ProjectDefect`,
   `ProjectCustomFieldDefinition/Value`).
2. Seed `system-default-v1` iz postojećeg template-a.
3. Backfill skripta koja povezuje postojeće korake sa template
   redovima.
4. UI:
   - `src/modules/projects/templates/` — editor šablona (dupliciraj,
     kreiraj, dodaj faze, podfaze, reorder, custom status, custom
     field).
   - `src/modules/projects/views/gantt/`, `kanban/`, `calendar/`,
     `timeline/`, `list/` — po manifestu.
   - Dashboard kartice modula.
5. `TaskPermission` — Projects dobija svoj sopstveni permission
   layer (`project_task.read/manage`) da PROJECT_MANAGER može da
   otvori zadatke.
6. Milestones model (`ProjectMilestone` sa due date, status, link
   ka koracima).
7. Approval workflows: proširenje postojećeg phase approval-a sa
   per-step approval (opcioni, nullable).
8. Verzije dokumenata: dodati `Document.version Int @default(1)` +
   `Document.previousVersionId String?`. Svaki novi upload nad
   istim `(entityType, entityId, name)` povećava verziju; stari
   ostaje dostupan.
9. Automatizacije: jednostavan rule engine (`src/modules/projects/
   automation/`) za "kad korak X pređe u COMPLETED, napravi task
   Y".

**Acceptance:**

- Postojeći projekti otvaraju tok bez izmene UX-a.
- Novi projekat može da ima custom šablon sa 18 faza iz
  specifikacije.
- Gantt se renderuje za test projekat.
- Kanban prikazuje zadatke po koracima.
- Calendar prikazuje faze, korake i task-ove zajedno.
- Verzija 2 dokumenta se učitava; verzija 1 ostaje dostupna.

## Faza 7 — Finance modul

**Cilj:** budžeti, planirano/stvarno, cash flow sa odlivima,
krediti, izlazne fakture.

**Zadaci:**

1. Proširenje `ProjectExpense` (nove kolone — vidi
   `DATABASE_ARCHITECTURE.md`).
2. Novi modeli: `FinanceCategory`, `FinanceCostCenter`,
   `FinanceBudget`, `FinanceBudgetLine`, `FinanceInvoice`,
   `FinanceInvoiceItem`, `FinanceObligation`, `FinanceLoan`,
   `FinanceLoanInstallment`.
3. Seed sistemskih kategorija (iz enum-a `ProjectExpenseCategory`).
4. Approval workflow za troškove (`DRAFT → SUBMITTED → APPROVED → PAID`).
5. Cash flow sa odlivima: proširi `cash-flow.service.ts` da
   čita `ProjectExpense` i `ProjectExpensePayment`.
6. Profitabilnost sa FX konverzijom (pita za pravilo valuta — videti
   `MODULAR_ARCHITECTURE.md`).
7. Finance dashboard, reports, export.
8. Jasno obeležavanje u UI: "Finance modul nije fiskalni
   računovodstveni sistem."

**Acceptance:**

- Budžet po projektu + po fazi, prikaz plan vs stvarno.
- Approval queue radi.
- Cash flow prikazuje oba smera.
- Izlazna faktura se kreira, PDF generiše, broj upisuje.

## Faza 8 — Integracije

**Cilj:** opcioni međumodulski linkovi preko outbox-a.

**Zadaci:**

1. Tabele `OrganizationIntegration`, `IntegrationSyncRun`,
   `IntegrationOutbox`.
2. `src/modules/contracts/` — interface + provider funkcije za:
   - `sales-to-finance` (payments, installments, outstanding debt,
     refunds)
   - `projects-to-finance` (budget per phase, expenses per phase)
   - `sales-to-projects` (credit docs sent, clauses issued,
     handover done)
   - `sales-to-manager` (BuildingHandoverRequest — već postoji,
     samo wrap)
3. Outbox radnik: `src/server/jobs/definitions.ts` dobija
   `integration-outbox-dispatch` (svakih 60 sekundi).
4. Reconciliation posao: `integration-reconcile` (dnevno).
5. UI: Integrations tab u Super Adminu + per-tenant toggle u
   Settings.

**Acceptance:**

- Deaktivacija Finance modula zaustavlja Sales → Finance sync bez
  greške.
- Reaktivacija Finance modula i ručno pokretanje reconcile-a
  popunjava Finance bez duplikata.

## Faza 9 — Paketi i limiti

**Cilj:** konfigurabilni paketi, uklanjanje hardkodovanih kodova.

**Zadaci:**

1. Nove tabele (`PlanModule`, `PlanFeature`, `PlanLimit`,
   `OrganizationLimitOverride`).
2. Backfill iz postojećih legacy kolona.
3. Novi tipovi paketa: Custom, Pilot (dodati kao oznaku; iznutra
   isto kao trial).
4. Generički `assertLimit(orgId, resource, extra = 1)` koji zamenjuje
   `assertQuota`. Stari `assertQuota` postaje thin wrapper.
5. Ukloni hardkodovane kodove paketa iz
   `src/lib/billing/{white-label,agency-partner}.ts` i
   `src/features/platform-admin/new-organization-form.tsx` —
   zameni čitanjem iz `plan_feature` / `plan_module`.
6. Seed koji ne prepisuje izmene (upsert `create` samo ako ne
   postoji).
7. `docs/SUBSCRIPTION_ARCHITECTURE.md`.

**Acceptance:**

- Super Admin može da kreira Custom paket bez diraonja koda.
- Smanjenje limita ne briše postojeće redove; UI prikazuje warning
  banner za org koji je nad limitom.

## Faza 10 — UI reorganizacija

**Cilj:** Module Switcher, dinamička navigacija i dashboard.

**Zadaci:**

1. Module Switcher: dropdown u sidebaru sa listom ACTIVE modula
   za trenutnu organizaciju. Izbor menja `activeModule` u cookie
   ili query param — ne menja aktivnu organizaciju.
2. `navigation.ts` postaje računat iz manifesta: filter po
   module state → feature state → permission.
3. `/dashboard` postaje globalni Overview: kartice iz manifesta
   svakog ACTIVE modula.
4. Breadcrumbs: `src/components/app/breadcrumbs.tsx` renderuje iz
   route pattern-a (konfiguracija po modulu).
5. Globalna pretraga: postojeći `search.service.ts` postaje
   fan-out preko `searchProviders` iz manifesta (filter po ACTIVE
   module + permission).
6. `loading.tsx` + `error.tsx` po glavnoj route grupi.
7. Toaster (`sonner`) mount u `src/components/app/providers.tsx`
   (ispravka audit nalaza bug #1).
8. Projekat detail page (`/projekti/[id]`) deli se u tabove:
   Overview, Prodaja (sales), Tok (projects), Finansije (finance),
   Dokumenti. Tabovi se skrivaju ako je modul INACTIVE.
9. Onboarding popravke (dead links iz audit nalaza bug #2).

**Acceptance:**

- Tenant sa samo Projects aktivnim ne vidi Sales/Finance u nav-u.
- Toast poruka na akciji se pojavljuje.
- Breadcrumbs prikazuju na svih 10 ključnih ruta.

## Faza 11 — Migracije i testiranje

**Cilj:** verifikovati sve kombinacije i tokove.

**Zadaci:**

1. Test matrica 8 kombinacija modula (+ Core-only).
2. Activation/deactivation/reactivation tokovi — automatizovani
   integracioni testovi.
3. Trial + scheduled activation testovi.
4. Multi-tenant isolation matrix (po nalazima iz audita +
   novi za nove tabele).
5. Playwright autentifikovani tokovi (desktop + mobilni):
   - Investor: full ciklus prodaje.
   - Agency: ponuda → rezervacija → provizija.
   - Manager: naplata + skupština.
6. Migration dry-run na kopiji produkcione baze (Docker Postgres
   sa dump-om).
7. Rollback simulacija: vrati image, verifikuj da aplikacija radi.
8. `docs/TESTING_REPORT.md` sa stvarno izvršenim rezultatima.

**Acceptance:**

- Svi 8 kombinacija prolaze.
- Rollback image simulacija prolazi.
- Migration dry-run pokaže 0 destrukcije.

## Faza 12 — Završna dokumentacija

**Cilj:** 15 dokumenata usklađeno sa kodom.

**Zadaci:**

1. Preostali docs (gotovo već svi):
   - `MODULE_REGISTRY.md` (Faza 2).
   - `FEATURE_REGISTRY.md` (Faza 3).
   - `PERMISSION_MATRIX.md` (Faza 3).
   - `INTEGRATION_ARCHITECTURE.md` (Faza 8).
   - `SUBSCRIPTION_ARCHITECTURE.md` (Faza 9).
   - `TESTING_REPORT.md` (Faza 11).
   - `IMPLEMENTATION_CHANGELOG.md` (Faza 12).
2. Usklađivanje postojećih zastarelih dokumenata (`docs/
   architecture.md`, `docs/permissions.md`, `docs/
   roles-and-plans.md`).
3. Dodati "Modularna platforma" sekciju u `README.md`.
4. Docs u `docs/` moraju da odgovaraju stvarnoj implementaciji
   (audit nalaz).

**Acceptance:**

- Sve 15 docs postoje i aktuelni su.
- Internal link check prolazi.
