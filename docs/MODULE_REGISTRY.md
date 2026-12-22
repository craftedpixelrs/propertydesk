# Module Registry

Spisak modula i njihovih funkcionalnosti kakav ima implementacija posle
Faze 2. Referentni fajlovi:

- `src/modules/types.ts` — tipovi.
- `src/modules/registry/define.ts` — helperi `defineModule` / `defineFeature`.
- `src/modules/registry/index.ts` — centralni registar i resolveri.
- `src/modules/<id>/manifest.ts` — manifest svakog modula.
- `src/server/services/modules/module-state.service.ts` — čitanje i
  mutacije per-organizaciji stanja.

## 1. Osnovni koncept

**Modul** je grupa funkcionalnosti sa zajedničkim ulaznim stranicama,
permisijama i zadacima. Svaki modul ima:

- stabilan `id`,
- srpski naziv i opis,
- listu feature-a,
- listu navigacije (opciono),
- API i stranice koje "poseduje",
- zavisnosti ka drugim modulima (opciono),
- ugovore sa drugim modulima (Faza 8).

**Feature** je pojedinačna funkcionalnost unutar modula. Pipeline u
`requirePermission` proverava, pored postojeće permisije, da li je feature
ENABLED. Ako nije, odbija pristup. Feature se tipično mapira na jedan ili
više permission ključeva iz `src/server/permissions/access-control.ts`.

## 2. Moduli

### 2.1 Core (`core`)

Osnovni sloj platforme. Uvek aktivan, nije u Module Switcher-u.

**Pokriva:**

- Autentifikacija i sesije (Better Auth)
- Organizacije, članovi, uloge i pozivi
- Audit log
- Biblioteka dokumenata (opšta dokumenta van prodaje/projekta)
- Tenant settings
- Pregled pretplate i faktura (read-only za tenant)
- Platform administracija (SUPER_ADMIN)
- Platform billing operacije (SUPER_ADMIN)
- Viber obaveštenja (opt-in)

**Feature ID-jevi:**

| Feature ID | Opis | Default |
|---|---|---|
| `core.organization` | Kreiranje i podešavanje organizacije | enabled |
| `core.audit` | Čitanje audit zapisa | enabled |
| `core.documents-library` | Biblioteka opštih dokumenata | enabled |
| `core.reports` | Pristup izveštajima | enabled |
| `core.tenant-billing-viewer` | Pregled pretplate i faktura | enabled |
| `core.viber-notifications` | Viber poruke kupcima | disabled (opt-in) |
| `core.platform-admin` | Administracija platforme (SUPER_ADMIN) | enabled |
| `core.platform-billing` | SaaS billing operacije | enabled |
| `core.user-admin-tools` | Better Auth admin plugin gates | enabled |

### 2.2 Prodaja (`sales`)

Prodajni tok investitora i agencijski partnerski kanal.

**Pokriva:**

- Projekti (osnovni podaci i prodajni pogled)
- Jedinice (inventar, cene, statusi)
- Kupci (CRM)
- Rezervacije (interno + javni zahtevi)
- Prodaje, planovi otplate, uplate
- Agencije, provizije
- Javni mikrosajt projekta i link za kupca

**Feature ID-jevi:**

| Feature ID | Opis |
|---|---|
| `sales.projects` | Projekti (prodajni pogled) |
| `sales.handover-to-manager` | Predaja projekta upravniku |
| `sales.inventory` | Inventar jedinica |
| `sales.leads` | Kupci i CRM |
| `sales.reservations` | Rezervacije (interne) |
| `sales.reservations-public` | Javni zahtev za rezervaciju |
| `sales.deals` | Prodaje i dosijei |
| `sales.payments` | Uplate (rate otplate) |
| `sales.agencies` | Agencijski partnerski kanal |
| `sales.commissions` | Provizije |
| `sales.public-microsite` | Javni mikrosajt projekta |
| `sales.buyer-share-link` | Javni link za kupca |

### 2.3 Projekti — tok (`projects`)

Vođenje toka projekta investitora.

**Pokriva:**

- Tok projekta (19 koraka u 5 faza)
- Odobravanje faza (vlasnik/administrator)
- Knjiga troškova projekta
- (Faza 6) zemljišne parcele, hipoteke, zavisnosti zadataka, Gantt

**Feature ID-jevi:**

| Feature ID | Opis |
|---|---|
| `projects.process` | Tok projekta (koraci) |
| `projects.phase-approval` | Odobravanje faza |
| `projects.costs` | Knjiga troškova (deljeno sa Finance) |

**Zavisnosti:** `sales` (projekat se prvo kreira kroz Sales).

### 2.4 Finansije (`finance`)

Interni finansijski sloj tenant-a.

**Napomena:** nije fiskalni računovodstveni sistem. UI mora eksplicitno
da obeleži da modul nije zamena za knjigovodstveni paket.

**Faza 2:** registruje se sa jednim feature-om koji deli `project.costs`
permisiju sa Projects modulom. Nove feature-i (`finance.budgets`,
`finance.outgoing-invoices`, `finance.loans`, itd.) i permisije dodaju
se u Fazi 7 zajedno sa novim tabelama (`FinanceBudget`,
`FinanceInvoice`, `FinanceLoan`, itd.).

**Feature ID-jevi (Faza 2 — placeholder):**

| Feature ID | Opis |
|---|---|
| `finance.cost-book-viewer` | Pregled knjige troškova iz finansijskog ugla |

**Zavisnosti:** `sales`, `projects`.

### 2.5 Upravnik zgrada (`manager`)

Modul za upravnike zgrada. Zatečen iz Faze 11 pre modularizacije;
registruje se bez izmene ponašanja.

**Pokriva:**

- Zgrade i posebni delovi
- Zaduženja (dues), tarife, uplate, opomene, otpisi
- Uvoz bankovnih izvoda i matching uplata
- Prijava kvarova i rad sa izvođačima
- Skupštine i glasanja
- Obaveštenja stanarima
- Magic link stanarski portal

**Feature ID-jevi:**

| Feature ID | Opis |
|---|---|
| `manager.buildings` | Zgrade i posebni delovi |
| `manager.dues` | Zaduženja i uplate |
| `manager.tickets` | Kvarovi i izvođači |
| `manager.assemblies` | Skupštine i glasanje |
| `manager.notices` | Obaveštenja stanarima |
| `manager.residents` | Stanarski portal |

**Primenjuje se samo za:** `MANAGER` tip organizacije.

## 3. Stanje modula po organizaciji

Red u tabeli `organization_module` opisuje stanje jednog modula za jednu
organizaciju. Dozvoljena stanja:

| State | Pipeline tretira kao | Napomena |
|---|---|---|
| `ACTIVE` | Pristupan | Normalno |
| `TRIAL` | Pristupan dok `trialEndsAt > now` | Istek automatski gasi |
| `SUSPENDED` | Zabranjen | Billing/operater ga postavlja |
| `INACTIVE` | Zabranjen | Nikad aktiviran ili ugašen |
| `SCHEDULED_ACTIVATION` | Zabranjen do `scheduledFor` | Posle vremena automatski ACTIVE |
| `SCHEDULED_DEACTIVATION` | Pristupan do `scheduledFor` | Posle vremena automatski INACTIVE |

Svaka promena stanja upisuje red u `organization_module_event`
(append-only). Red ima `previousState`, `newState`, `kind`
(`ACTIVATED`/`DEACTIVATED`/`TRIAL_STARTED`/…), `actorUserId`, `reason` i
`metadata`.

Core modul se nikad ne menja — uvek je ACTIVE, čak i za organizacije
koje nemaju red (fallback u servisnom sloju).

## 4. Stanje feature-a po organizaciji

Odluka o tome da li je feature omogućen ide u sledećem redosledu:

1. Ako roditeljski modul **nije ACTIVE/TRIAL** → feature je DISABLED
   (source = `module-inactive`).
2. Ako postoji `organization_feature_override` → vraća se taj state
   (source = `organization-override`).
3. Ako postoji `platform_feature_flag` → vraća se taj state (source =
   `platform-flag`).
4. Inače default iz manifesta (`defaultEnabled`).

Super Admin UI u Fazi 5 izlaže stavke 2 i 3.

## 5. Pipeline režim

Tabela `platform_security_settings` (singleton) ima kolonu
`moduleAuthzMode`:

- `off` — pipeline preskače module/feature check.
- `shadow` (default) — računa, upisuje potencijalne odbijanice u audit
  log, ali propušta pristup. Koristi se dok Faza 3 ne verifikuje
  pokrivenost ruta.
- `enforce` — odbija sa 403 i `MODULE_INACTIVE` / `FEATURE_DISABLED`.

Prebacivanje se vrši iz Super Admin UI-ja (Faza 5) ili direktnim
upsert-om na `platform_security_settings` (za nuždu).

## 6. Grandfathering

Postojeće organizacije u produkciji dobijaju sve module koje realno
koriste sa oznakom `grandfathered = true`:

- INVESTOR → `core`, `sales`, `projects`, `finance`
- AGENCY → `core`, `sales`
- MANAGER → `core`, `manager`

Backfill skripta `prisma/scripts/backfill-organization-modules.ts` je
idempotentna i podržava `--dry-run`. Red sa `grandfathered = true` ne
može da se vrati u INACTIVE automatski — operater mora eksplicitno da
klikne "Deaktiviraj".

Backfill je deo rollout plana (Faza 2 PR → merge → migracija → backfill
→ Faza 3). Vidi `docs/MIGRATION_PLAN.md`.

## 7. Dodavanje novog modula

1. Napravi `src/modules/<id>/manifest.ts` sa `defineModule({ id: "<id>", ... })`.
2. Uvezi manifest u `src/modules/registry/index.ts` i dodaj ga u
   `MODULE_IDS` niz (`src/modules/types.ts`).
3. Dodaj feature-e i njihove permission ID-jeve.
4. Dodaj rute i API prefikse.
5. Ažuriraj `docs/MODULE_REGISTRY.md`.
6. Dodaj seed / backfill za postojeće organizacije ako treba.

Svi feature ID-jevi su globalno jedinstveni. `registry/index.ts`
validira jedinstvenost pri učitavanju; test
`src/modules/registry/registry.test.ts` fiksira pravila.

## 8. Dodavanje nove permisije u modul

1. Dodaj permisiju u `src/server/permissions/access-control.ts`.
2. U manifestu modula, dodaj permisiju u relevantan feature.
3. Ako je permisija zajednička između modula (npr. deljenje pristupa
   knjigi troškova), navedi je u oba manifesta. `getSharedPermissions`
   će je prepoznati kao deljenu — Impact Preview je tretira drugačije.

## 9. Testovi

- `src/modules/registry/registry.test.ts` — validacija, resolveri,
  jedinstvenost.
- `src/modules/registry/boundaries.test.ts` — modularne granice (jedan
  komercijalni modul ne importuje drugi direktno).

Kasnije faze dodaju:

- `src/tests/modules/route-coverage.test.ts` (Faza 3) — svaka API ruta
  ima ili permisiju ili explicit public mark.
- `src/tests/integration/modules/*.test.ts` (Faza 3) — pravi Postgres,
  activation / deactivation / reactivation.
