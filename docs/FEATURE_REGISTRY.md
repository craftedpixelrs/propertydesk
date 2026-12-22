# Feature Registry

Kompletan katalog funkcionalnosti (feature-a) koje manifest svakog
modula deklariše. Pipeline u `src/server/permissions/require.ts` čita
ovu mapu da proveri da li je feature ENABLED pre nego što dozvoli
pristup permisiji.

Normativni izvor je `src/modules/<id>/manifest.ts`. Ovaj dokument prati
stanje posle Faze 3.

## 1. Kako funkcioniše feature state

Odluka ide u sledećem redosledu (vidi
`src/server/services/modules/module-state.service.ts#resolveEffectiveFeatureState`):

1. **Modul neaktivan** → feature je DISABLED, source = `module-inactive`.
2. **Per-organizaciji override** (`organization_feature_override`) →
   vraća taj state, source = `organization-override`.
3. **Platform flag** (`platform_feature_flag`) → vraća taj state,
   source = `platform-flag`.
4. **Default** iz manifesta (`defaultEnabled`) → source =
   `default-enabled` ili `default-disabled`.

## 2. Pipeline režim

Tabela `platform_security_settings` (singleton) ima kolonu
`moduleAuthzMode`:

- `off` — pipeline preskače module/feature check.
- `shadow` (default) — računa odluku, upisuje potencijalni deny u
  `audit_log` (action `module.shadow_deny`), ali propušta pristup.
  Koristi se dok se verifikuje pokrivenost ruta u staging okruženju.
- `enforce` — baca `AuthError("MODULE_INACTIVE")` ili
  `AuthError("FEATURE_DISABLED")` i vraća 403.

Prebacivanje se radi iz Super Admin UI-ja (Faza 5) ili direktnim
`UPDATE platform_security_settings SET moduleAuthzMode = 'enforce'`.

## 3. Lista feature-a po modulu

### Core (`core`)

| Feature ID | Naziv | Default | Opis |
|---|---|---|---|
| `core.organization` | Organizacije i članstvo | enabled | Kreiranje organizacije, podešavanje profila, pozivi. |
| `core.audit` | Audit log | enabled | Čitanje audit zapisa organizacije. |
| `core.documents-library` | Biblioteka dokumenata | enabled | Opšta dokumenta van prodaje/projekta. |
| `core.reports` | Izveštaji | enabled | Pristup izveštajima po pravima člana. |
| `core.tenant-billing-viewer` | Pregled pretplate i faktura | enabled | Tenant-strana pretplate (read-only). |
| `core.viber-notifications` | Viber obaveštenja | **disabled** | Opt-in, vlasnik investitora uključuje. |
| `core.platform-admin` | Platforma — administracija | enabled | SUPER_ADMIN alati nad svim organizacijama. |
| `core.platform-billing` | Platforma — billing operacije | enabled | SaaS billing operacije (planovi, fakture, uplate). |
| `core.user-admin-tools` | Platforma — korisnički alati | enabled | Better Auth admin plugin gates. |

### Prodaja (`sales`)

| Feature ID | Naziv | Default | Opis |
|---|---|---|---|
| `sales.projects` | Projekti (prodajni pogled) | enabled | Kreiranje projekta, osnovni podaci. |
| `sales.handover-to-manager` | Predaja projekta upravniku | enabled | Zahteva Manager tenant. |
| `sales.inventory` | Inventar jedinica | enabled | Jedinice, cene, statusi, uvoz/izvoz. |
| `sales.leads` | Kupci i CRM | enabled | Evidencija, aktivnosti, zadaci po kupcu. |
| `sales.reservations` | Rezervacije (interne) | enabled | Kreiranje, odobravanje, otkazivanje. |
| `sales.reservations-public` | Javni zahtev za rezervaciju | enabled | `/p/r/<kod>` tag `public`. |
| `sales.deals` | Prodaje i dosijei | enabled | Konverzija, dokumentacija, primopredaja. |
| `sales.payments` | Uplate (rate otplate) | enabled | Deo prodajnog toka. |
| `sales.agencies` | Agencijski partnerski kanal | enabled | Registracija kupaca, zaštita, dozvoljene jedinice. |
| `sales.commissions` | Provizije | enabled | Obračun i izvodi. |
| `sales.public-microsite` | Javni mikrosajt projekta | enabled | `/p/projekat/<slug>` tag `public`. |
| `sales.buyer-share-link` | Javni link za kupca | enabled | `/p/kupac/<token>` tag `public`. |

### Projekti — tok (`projects`)

| Feature ID | Naziv | Default | Opis |
|---|---|---|---|
| `projects.process` | Tok projekta (koraci) | enabled | 19 koraka u 5 faza. |
| `projects.phase-approval` | Odobravanje faza | enabled | Vlasnik/administrator potvrđuje. |
| `projects.costs` | Knjiga troškova | enabled | **Deljeno sa Finance** (tag `shared-with-finance`). |

### Finansije (`finance`)

Faza 2 registruje placeholder. Faza 7 dodaje: `finance.budgets`,
`finance.categories`, `finance.cost-centers`, `finance.outgoing-invoices`,
`finance.obligations`, `finance.loans`, `finance.cash-flow`,
`finance.plan-vs-actual`, `finance.pl`.

| Feature ID | Naziv | Default | Opis |
|---|---|---|---|
| `finance.cost-book-viewer` | Pregled knjige troškova (finansijski ugao) | enabled | **Deljeno sa Projects** (tag `shared-with-projects`). |

### Upravnik zgrada (`manager`)

| Feature ID | Naziv | Default | Opis |
|---|---|---|---|
| `manager.buildings` | Zgrade i posebni delovi | enabled | Zgrade, posebni delovi, vlasnici, stanari. |
| `manager.dues` | Zaduženja i uplate | enabled | Tarife, generisanje, naplata, opomene, otpisi. |
| `manager.tickets` | Kvarovi i izvođači | enabled | Prijava, dodela, status, zatvaranje. |
| `manager.assemblies` | Skupštine i glasanje | enabled | Dnevni red, glasanje, zapisnik. |
| `manager.notices` | Obaveštenja stanarima | enabled | Kreiranje i objavljivanje. |
| `manager.residents` | Stanarski portal (magic link) | enabled | Slanje/opoziv magic linka. |

## 4. Kako se mapira permisija na feature

Pipeline u `requirePermission` zove
`findModuleAndFeatureForPermission(permission)` koji:

1. Nađe prvi modul čiji manifest sadrži feature koji nabraja permisiju.
2. Vrati `{ moduleId, featureId }`.

Deljene permisije (npr. `project.costs` koja je u Projects i Finance)
rešavaju se kroz `getFeaturesByPermission`. Impact Preview u Super
Adminu koristi `getSharedPermissions()` da ne kaže korisniku "izgubićeš
troškove" kad je drugi modul još uvek aktivan.

## 5. Dodavanje novog feature-a

1. Dodaj entry u `features: [...]` relevantnog manifesta
   (`src/modules/<id>/manifest.ts`):
   ```ts
   {
     id: "projects.gantt",
     name: "Gantt pregled projekta",
     description: "Vremenska linija sa zavisnostima i kritičnim putem.",
     permissions: ["project.process"],
     defaultEnabled: true,
   }
   ```
2. Ako feature uvodi novu permisiju, dodaj je u
   `src/server/permissions/access-control.ts` i role mape.
3. Ažuriraj ovaj dokument i `MODULE_REGISTRY.md`.
4. Test `src/modules/registry/registry.test.ts` automatski validira
   jedinstvenost feature ID-a.

## 6. Grandfathering

Postojeće organizacije posle backfill-a (Faza 2) imaju sve feature-e
koje realno koriste **ENABLED** kroz `organization_feature_override`
sa `grandfathered: true`. Platform flag, kad bude postavljen
globalno za novi feature, ne menja override — grandfathered organizacija
zadržava feature.

Ovo omogućava:

- Nova funkcionalnost (npr. Gantt) ide u novi paket "Projects+" sa
  platform flag-om disabled za postojeće tenant-e.
- Grandfathered tenant-i i dalje vide samo feature-e koje su koristili
  pre modularizacije.

## 7. Audit

Svaka promena feature state-a upisuje `audit_log` red:

- `action = "feature.enabled"` / `"feature.disabled"` / `"feature.override_set"`
- `entityType = "Feature"`, `entityId = feature.id`
- `organizationId` postavljen (za override) ili null (za platform flag).

Shadow mode dodaje `action = "module.shadow_deny"` / 
`"feature.shadow_deny"` sa metadatom koja dokumentuje:

- `permission` koja je zatražena,
- `moduleState` i `featureState`,
- `wouldThrow` (`MODULE_INACTIVE` / `FEATURE_DISABLED`).
