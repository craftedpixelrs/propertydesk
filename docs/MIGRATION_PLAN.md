# Migration Plan — PropertyDesk modularizacija

## 1. Ciljevi

- Nema destruktivnih migracija (`DROP TABLE`, `DROP COLUMN`,
  `RENAME`, `TRUNCATE`, `DELETE FROM`).
- Postojeći produkcioni podaci se **ne menjaju** bez eksplicitne
  potvrde.
- Backward kompatibilnost: aplikacija pre i posle migracije radi
  na **istoj verziji šeme** tokom rollout-a (expand-contract
  obrazac).
- Svaka migracija testirana na kopiji podataka pre produkcije.

## 2. Principi

### Expand-contract

1. **Expand:** dodati nove kolone/tabele uz nullable + defaults.
2. **Backfill:** idempotentni posao popuni nove kolone.
3. **Dual write:** stari i novi sloj koda pišu oba oblika (gde
   je potrebno).
4. **Switch read:** aplikacija čita novi oblik.
5. **Contract:** (**van ovog projekta** — zahteva posebnu
   koordinaciju i backup).

### Jedna migracija — jedan commit

- Svaki `migration.sql` ide u svoj commit sa tagom
  `[skip-prod-app]` dok se ne prođe staging.
- Posle staging verify-a i ručnog odobrenja, uklanja se
  `[skip-prod-app]` i push u main pokreće produkcijsku migraciju.

### `prisma migrate deploy`, ne `migrate dev`

Nikad ne pokrećemo `prisma migrate dev` nad bilo kojom bazom koja
nije lokalna docker instanca. Produkcija ide `migrate deploy`.

## 3. Redosled migracija po fazama

```
Faza 2:  20270115_module_registry.sql
         20270115_platform_feature_flag.sql
Faza 3:  20270116_platform_security_authz_mode.sql
Faza 6:  20270120_process_templates.sql
         20270121_project_defects_custom_fields.sql
         20270122_project_step_template_fk.sql
Faza 7:  20270125_finance_expense_expansions.sql
         20270126_finance_categories_cost_centers.sql
         20270127_finance_budgets.sql
         20270128_finance_invoices_obligations.sql
         20270129_finance_loans.sql
Faza 8:  20270201_integration_outbox.sql
Faza 9:  20270205_plan_modules_features_limits.sql
         20270206_organization_limit_overrides.sql
```

Datumi su placeholder. Svaka migracija je samostalna i reverzibilna
(jer dodaje, ne menja).

## 4. Backfill planovi

### Backfill 1 — Organization modules (posle Faza 2)

**Skripta:** `prisma/scripts/backfill-organization-modules.ts`

**Što radi:**

1. Za svaku `Organization` sa postojećim `OrganizationProfile`:
   - `INVESTOR` → upsert `OrganizationModule` za `sales`,
     `projects`, `finance` (sa `grandfathered: true`).
   - `AGENCY` → `sales`.
   - `MANAGER` → `manager`.
2. Upiši `OrganizationModuleEvent` sa `kind: "grandfathered"` i
   `actorUserId: null`, `reason: "initial grandfather rollout"`.
3. Idempotent: ako red već postoji, ne menja ga (`update: {}`).

**Dry-run:** `--dry-run` prikaže JSON sa koracima bez pisanja.

**Očekivana izlazna linija:**
```
[backfill] processed=142 inserted=426 skipped=0 dry_run=false
```

### Backfill 2 — Plan feature mapping (posle Faza 9)

**Skripta:** `prisma/scripts/backfill-plan-defaults.ts`

**Što radi:**

1. Za svaki `SaaSPlan`:
   - Mapiraj legacy limite u `plan_limit` redove.
   - Na osnovu `plan.audience` i `plan.code` odluči module u
     `plan_module`:
     - `audience = INVESTOR` ili `null` → sales + projects + finance
     - `audience = AGENCY` → sales
     - `audience = MANAGER` → manager
     - `code startsWith "upravnik-"` → manager (fallback)
2. `features` kolona na planu ostaje nedirana; nove kolone u
   `plan_feature` se popunjavaju iz manifesta default-a (samo
   upsert ako ne postoji; postojeće se ne menjaju).

### Backfill 3 — Process templates (posle Faza 6)

**Skripta:** `prisma/scripts/backfill-process-templates.ts`

**Što radi:**

1. Kreira `ProcessTemplate(code: "system-default-v1", name: "...",
   isSystem: true)`.
2. Za svaku šifru iz `src/lib/projects/process-template.ts`, kreira
   `ProcessTemplateStep` sa istim `templateKey`.
3. Za svaku fazu, kreira `ProcessTemplatePhase` sa istim
   `phaseKey`.
4. Za svaki postojeći `ProjectStep` sa `templateKey != null`,
   upisuje FK `processTemplateStepId`.
5. Za svaki `ProjectPhase`, upisuje `processTemplatePhaseId`.

Posle backfill-a, hardkodovani `process-template.ts` postaje
fallback za vremenski jaz između deploy-a i backfill-a; posle tri
release-a se može ukloniti.

## 5. Staging verifikacija

Pre svake migracije na produkciji:

1. **Kopiraj produkcionu bazu** u side docker Postgres (ne
   `demo` bazu koja se već deli sa staging-om).
2. `prisma migrate deploy` protiv kopije.
3. Pokreni backfill u dry-run modu, proveri JSON.
4. Pokreni backfill stvarno.
5. Smoke test: `pnpm test` + ručna provera ključnih tokova.
6. Ispiši "pre" i "posle" statistike (broj redova po tabeli).

## 6. Produkcijska primena

### Pre migracije

1. **Backup verify:** potvrdi da postoji restore-testiran Supabase
   backup < 24h star.
2. **Scheduled window:** kraj dana (minimalan saobraćaj).
3. **Freeze:** nijedna druga izmena na main-u tokom window-a.
4. **Sentry on alert:** povišen prag za error spike.

### Tokom migracije

1. `prisma migrate deploy` (nije destruktivno — brzo).
2. Backfill u dry-run režimu, verify JSON.
3. Backfill u stvarnom režimu.
4. Health check: `/api/v1/health` + `/api/v1/health/ready`.
5. Smoke test: Super Admin → novi "Modules" tab pokazuje
   grandfathered redove.

### Posle migracije

1. Monitor Sentry 1h.
2. Monitor `audit_log` za `authz.shadow_deny` (ako je u shadow
   režimu).
3. Posle 7 dana clean shadow log-a, prebaci na `enforce`.

## 7. Posebno: encryption foundation

Postojeći dual-write (`v1.iv.tag.ct` + `*Hash`) nastavlja da radi.
Modularizacija ne dira PII polja. Phase D plana enkripcije (drop
plaintext kolona 2–5. januar 2027) je **van opsega** ovog projekta
i mora da se koordinira posebno — nije uključen u ovaj migration plan.

## 8. CI promene

Pre nego što pokrenemo bilo koju migraciju iz CI-ja u produkciji,
preporučuje se (uz vaše odobrenje):

- Dodati `pull_request` trigger za lint/typecheck/test (ne za
  deploy).
- Dodati `pnpm prisma migrate diff` check na PR-u (detektuje
  neplanirane šema promene).
- Dodati backup verify step pre `migrate deploy` u produkcijskoj
  grani.

Ove izmene su projektovane u `IMPLEMENTATION_ROADMAP.md`, ali se
primenjuju samo uz eksplicitnu potvrdu — ovaj plan ne pokreće
produkcijske migracije dok ne dobijem zeleno svetlo za svaki korak.

## 9. Idempotentnost

Svaka migracija ima test:

```ts
describe("migration XYZ", () => {
  it("is idempotent when applied twice", async () => {
    await applyMigration();
    await applyMigration(); // should not throw, should be no-op
  });
});
```

Backfill skripte takođe:

```ts
describe("backfill XYZ", () => {
  it("does not create duplicates on second run", async () => {
    const first = await runBackfill();
    const second = await runBackfill();
    expect(second.inserted).toBe(0);
    expect(second.skipped).toBeGreaterThan(0);
  });
});
```

## 10. Dozvoljene promene bez odobrenja

- Dodavanje nove tabele (bez FK ka postojećim).
- Dodavanje nullable kolone sa defaults na postojeću tabelu.
- Dodavanje indeksa.
- Dodavanje enum vrednosti.
- Dodavanje `@@unique` na nove tabele.

## 11. Promene koje traže eksplicitnu potvrdu

- Dodavanje FK ka postojećoj tabeli (menja constraint, može
  blokirati INSERT u loše scoped-ovanim redovima).
- Promena `onDelete` ponašanja.
- Dodavanje NOT NULL kolone bez default-a.
- Dodavanje jedinstvenog indeksa na postojeću tabelu (može
  failovati ako postoje duplikati).
- Bilo šta što bi se moglo smatrati destruktivnim.
