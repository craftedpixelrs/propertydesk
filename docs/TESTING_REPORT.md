# Testing Report (Faza 11)

Dokument obuhvata plan testiranja i trenutno stanje za prelazak
PropertyDesk-a na modularnu platformu. Pokriva matricu 8 kombinacija
modula, scenarije aktivacije/deaktivacije/reaktivacije, trial i
scheduling, izolaciju tenanta, Playwright e2e i dry-run migracije.

## 1. Matrica 8 kombinacija modula

Core modul je uvek ACTIVE. Tri komercijalna modula (Sales, Projects,
Finance) mogu biti ACTIVE ili INACTIVE → 2³ = 8 kombinacija. Manager
modul se tretira kao "orgType-driven" i nije u glavnoj matrici.

Fajl: `src/tests/modules/module-matrix.test.ts` — 16 testova (8 za
getOrganizationModules + dodatni za nav filtering, trial, scheduling).

| # | Sales | Projects | Finance | Pokriveno kao |
|---|:-----:|:--------:|:-------:|---------------|
| 1 | OFF   | OFF      | OFF     | `sales:OFF / projects:OFF / finance:OFF` |
| 2 | ON    | OFF      | OFF     | `sales:ON / projects:OFF / finance:OFF` |
| 3 | OFF   | ON       | OFF     | `sales:OFF / projects:ON / finance:OFF` |
| 4 | ON    | ON       | OFF     | `sales:ON / projects:ON / finance:OFF` |
| 5 | OFF   | OFF      | ON      | `sales:OFF / projects:OFF / finance:ON` |
| 6 | ON    | OFF      | ON      | `sales:ON / projects:OFF / finance:ON` |
| 7 | OFF   | ON       | ON      | `sales:OFF / projects:ON / finance:ON` |
| 8 | ON    | ON       | ON      | `sales:ON / projects:ON / finance:ON` |

Za svaku kombinaciju test proverava:
- da je Core uvek `active = true`,
- da je svaki toggleable modul u vraćenoj listi tačno u očekivanom stanju,
- da je Manager uvek `INACTIVE` kad nije eksplicitno aktiviran,
- da je ukupan broj modula = `MODULE_IDS.length`.

## 2. Aktivacija / deaktivacija / reaktivacija

Pokriveno u 2 nivoa:

### Jedinično (mock Prisma)
- `src/tests/modules/module-matrix.test.ts` — trial expiry, scheduled
  activation u prošlosti/budućnosti.
- `src/server/services/integrations/outbox.service.test.ts` —
  `reconcileAfterReactivation()` vraća SKIPPED u PENDING kad se modul
  reaktivira (Faza 8).

### Integraciono (pravi Postgres)
- `src/tests/integration/modules/module-state.integration.test.ts` —
  activate/deactivate/suspend/unsuspend sekvence, startTrial, cancel
  schedule, feature state nasleđivanje.

Preduslov za integracione testove: lokalni Docker Postgres
(`docker-compose.dev.yml`) + `pnpm prisma migrate deploy` sa
`DATABASE_URL=postgresql://pd:pd@localhost:55432/propertydesk`.

Komanda:
```powershell
$env:DATABASE_URL="postgresql://pd:pd@localhost:55432/propertydesk?schema=public"
pnpm test:integration
```

## 3. Trial i zakazivanje

Pokriveno u `module-matrix.test.ts`:
- Istekli TRIAL (`trialEndsAt < now`) → `active = false`.
- Aktivan TRIAL (`trialEndsAt > now`) → `active = true`.
- `SCHEDULED_ACTIVATION` sa `scheduledFor < now` → ACTIVE.
- `SCHEDULED_ACTIVATION` sa `scheduledFor > now` → INACTIVE.

Pozadina: `startTrial`, `scheduleActivation`, `scheduleDeactivation`,
`cancelSchedule` u `module-state.service.ts` su pokriveni
integracionim testovima.

## 4. Izolacija tenanta

Fajl: `src/tests/modules/tenant-isolation.test.ts` — 6 testova
koji proveravaju da kritični servisi UVEK dodaju `organizationId` u
Prisma `where`/`data` klauzule:
- `outbox.publishEvent` → `data.organizationId`
- `outbox.outboxSummary` → `where.organizationId`
- `outbox.reconcileAfterReactivation` → `where.organizationId`
- `cashflow.recordCashflow` → `data.organizationId`
- `cashflow.summarizeCashflow` → `where.organizationId`
- `quotas.assertLimit` → `where.organizationId`

Širi pokrivač je u route coverage testu (Faza 3):
`src/tests/modules/route-coverage.test.ts` — svaka `route.ts` ili
poziva `require*` ili je eksplicitno u `PUBLIC_ROUTE_PATHS`. Tako se
sprečava da nova ruta zaobidje authz i scope-ovanje.

## 5. Playwright (desktop + mobilni)

Konfiguracija: `playwright.config.ts` ima dva projekta:
- `chromium-desktop` (Desktop Chrome)
- `chromium-mobile` (Pixel 7)

Spec-ovi:
- `e2e/smoke.spec.ts` — zdravlje API-ja, sign-in strana.
- `e2e/module-switcher.spec.ts` (Faza 11) — proverava da je Toaster
  mount-ovan (Faza 10 regresija-check) i da sign-in nema pageerror-a.
- `e2e/{investor,agency,manager,security,public-share}-flow.spec.ts` —
  postojeći tenantski testovi.

Pokretanje (zahteva lokalni dev server):
```powershell
pnpm exec playwright install
pnpm exec playwright test
```

**Napomena:** e2e nije u ovoj Fazi uključen u CI gate — pokreće se
lokalno. Playwright + živa baza zahtevaju docker + build + seed.

## 6. Proba migracije na kopiji

### Postupak za QA
1. Napravi dump produkcione baze:
   ```powershell
   pg_dump -F c -f prod-copy.dump $PROD_DATABASE_URL
   ```
2. Podigni lokalni Docker Postgres (`docker-compose.dev.yml up -d`).
3. Restore-uj dump u **drugu** bazu (ne produkcionu):
   ```powershell
   pg_restore --clean --create --dbname=propertydesk_qa prod-copy.dump
   ```
4. Pokreni migracije:
   ```powershell
   $env:DATABASE_URL="postgresql://pd:pd@localhost:55432/propertydesk_qa?schema=public"
   pnpm prisma migrate deploy
   ```
5. Pokreni backfill modula i features-a (Faza 2 — kad postoji):
   ```powershell
   pnpm tsx prisma/scripts/backfill-modules.ts --dry-run
   # proveri izveštaj, pa bez --dry-run
   ```
6. Pokreni integracione testove nad kopijom:
   ```powershell
   pnpm test:integration
   ```
7. Pokreni e2e nad lokalnim dev serverom:
   ```powershell
   pnpm dev # u drugom terminalu
   pnpm exec playwright test
   ```

Svaki korak mora da ne baci — svaka greška se dokumentuje u
`docs/MIGRATION_PLAN.md` kao blocker za Phase D.

### Rezultat posle Faze 11 (lokalno, bez produkcione kopije)

Svaka migracija iz `prisma/migrations/` je aditivna (IF NOT EXISTS,
DO $$ BEGIN CREATE TYPE EXCEPTION WHEN duplicate_object blocks). Na
praznoj bazi `pnpm prisma migrate deploy` prolazi bez grešaka.

Kopija produkcione baze nije u ovoj iteraciji testirana (zahteva pristup
produkcionim backup-ima). Postupak gore je sve što treba QA inženjeru.

## 7. Trenutno stanje test suite-a (snapshot, kraj Faze 11)

```
Test Files: 113+ passed
Tests:      ~770 passed
Lint:       0 warnings (--max-warnings=0)
Typecheck:  0 errors (tsc --noEmit)
```

Rast kroz faze:
- Faza 0 baseline: 704
- Faza 2: 718
- Faza 3: 720
- Faza 4: 720
- Faza 5: 720
- Faza 6: 725
- Faza 7: 728
- Faza 8: 735 (+7 outbox)
- Faza 9: 748 (+13 plans)
- Faza 10: 748
- **Faza 11: ~770** (+16 matrix, +6 tenant isolation)

## 8. Preostalo za Fazu 12

- Playwright pokretanje kroz CI (sa seed-om i dev serverom u docker-u).
- Pokretanje stvarne probe migracije nad kopijom produkcije (zahteva
  pristup backup-ima koji nije u ovoj iteraciji).
- Vizuelna regresija (nije u scope-u Faze 11; treba posebno).
- Load/perf testovi (nije u scope-u Faze 11).

## 9. Kako se dodaje novi modul u matricu

1. Dodaj `ModuleId` u `src/modules/types.ts`.
2. Napiši `src/modules/<id>/manifest.ts` kroz `defineModule(...)`.
3. Registruj manifest u `src/modules/registry/index.ts`.
4. Proširi `TOGGLEABLE` listu u `src/tests/modules/module-matrix.test.ts`
   — automatski postaje 2^(n) kombinacija testova.
5. Pokreni `pnpm test` — nova kombinacija mora zelena.
