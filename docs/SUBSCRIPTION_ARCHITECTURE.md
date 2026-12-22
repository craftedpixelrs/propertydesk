# Subscription Architecture (Faza 9)

PropertyDesk tretira pakete kao podatke: svaki paket (`SaaSPlan`) ima
cenu po ciklusu, numeričke limite po resursu i proizvoljan JSON
`features` sa feature flag-ovima. Nema hardkodovanih plan-šifara u
servisima — provera se uvek radi preko `getPlanLimit()` i
`planHasFeature()`.

## Tipovi paketa (`SaaSPlanKind`)

| Kind       | Kada                                                  |
|------------|-------------------------------------------------------|
| `STANDARD` | Javni cenovnik. Prikazuje se u landing paketima.      |
| `CUSTOM`   | Ugovoren paket za jednu organizaciju (ne javno).      |
| `PILOT`    | Probni ugovor sa fiksnim istekom. Bez auto-renewal-a. |
| `TRIAL`    | Sistemski trial plan. Ne naplaćuje se.                |

Faza 9 je dodala `SaaSPlan.kind` sa default `STANDARD`, pa postojeći
redovi ostaju nepromenjeni po ponašanju.

## Model `SaaSPlan`

Šta plan nosi:

- **Cene po ciklusu** — `monthlyPrice`, `quarterlyPrice`,
  `semiAnnualPrice`, `annualPrice`, `onboardingFee`, `currency`.
- **Prvorazredni limiti** — `maxActiveProjects`, `maxUnits`,
  `maxMembers`, `maxAgencyConnections`, `maxManagedBuildings`,
  `maxManagedUnits`. `null` znači neograničeno.
- **`features` JSON** — feature flag-ovi i modulski limiti.
- **Vidljivost** — `active`, `publiclyAvailable`, `recommended`,
  `sortOrder`.
- **Trial** — `defaultTrialDays`.
- **Ciljna publika** — `audience` (`INVESTOR`, `AGENCY`, `MANAGER`,
  `null` = svi).

## `features` JSON

Struktura:

```jsonc
{
  "whiteLabel": true,
  "customDomain": false,
  "apiAccess": true,
  "webhooks": true,
  "auditLogRetentionYears": 7,
  "limits": {
    "budgets": 10,
    "outgoingInvoices": 500,
    "loans": 3,
    "customFieldsPerEntity": 20,
    "automationRules": 5
  }
}
```

Poznate šifre su u `KNOWN_PLAN_FEATURES` i `KNOWN_PLAN_LIMITS`
(`src/server/services/plans/plan-features.ts`). Dodavanje novog
feature-a: dopiši u listu i pozovi `planHasFeature(plan, "nova-sifra")`
u servisu — plan.json se može menjati bez deploy-a.

## Čitanje iz plana

```ts
import {
  planHasFeature,
  getPlanLimit,
  getPlanFeatureValue,
} from "@/server/services/plans/plan-features";

const canWhitelabel = planHasFeature(plan, "whiteLabel");
const budgetsLimit = getPlanLimit(plan, "budgets"); // number | null
const years = getPlanFeatureValue(plan, "auditLogRetentionYears");
```

**Nikad** nemoj pisati `plan.code === "growth"`. `white-label.ts` ima
privremeni legacy fallback na kod `growth`/`scale`, ali on će biti
uklonjen u Fazi 12 kad su svi planovi migrirani na eksplicitni
`features.whiteLabel = true`.

## Enforcement

### Prvorazredni resursi (`QuotaResource`)

Pozovi `assertQuota(orgId, "projects" | "units" | "members" | ...)`
pre upisa. Servis ne mora da računa trenutnu upotrebu — to radi
`loadQuotaSnapshot`.

### Proizvoljni (modulski) limiti

Pozovi `assertLimit({ organizationId, limitKey, currentUsage, label })`
sa izračunatim `currentUsage`. Primer za broj budžeta po projektu:

```ts
const active = await prisma.projectBudget.count({
  where: { organizationId, status: "ACTIVE" },
});
await assertLimit({
  organizationId,
  limitKey: "budgets",
  currentUsage: active,
  label: "aktivnih budžeta",
});
```

`assertLimit` čita vrednost iz `features.limits.<limitKey>`; ako je
`null`, ograničenje ne postoji.

### Ponašanje pri prekoračenju

Oba poziva bacaju `DomainErrors.quotaExceeded(...)` sa srpskom
porukom. Pozivalac treba da je prikaže korisniku kao banner
"Nadogradite paket" sa linkom na `/administracija/naplata`. Nema soft
limit-a ni warn-only moda — kreiranje se blokira.

Super Admin može privremeno povećati limit bez menjanja tarife:
otvorite plan u `/administracija/planovi/<id>` i izmenite kolonu ili
`features.limits`. Za jednokratno povišenje za jednu organizaciju,
napravite CUSTOM plan sa većim limitima i prebacite tu organizaciju na
njega.

## Custom / Pilot / Trial

### Custom

- Napravi plan sa `kind = CUSTOM` i `publiclyAvailable = false`.
- `code` treba da identifikuje klijenta, npr. `custom-acme-2027`.
- `monthlyPrice`/ciklus cene prema ugovoru.
- Prebaci organizaciju na njega preko `/administracija/organizacije/
  <id>/naplata` tab-a (Faza 5).

### Pilot

- `kind = PILOT`, `publiclyAvailable = false`.
- Postavi `OrganizationSubscription.endsAt` na datum isteka pilota i
  `autoRenew = false` — `expire-subscriptions` cron (Faza 4) će
  automatski da gasi pristup po isteku.
- Preko audit log-a je vidljivo kad je pilot istekao.

### Trial

- Sistem već ima `TRIAL` status na `OrganizationSubscription`. Plan sa
  `kind = TRIAL` je rezervisan za slučaj kad trial ne kopira cene
  nekog drugog paketa (npr. "demo" plan sa punim feature setom).
- Default trajanje: `plan.defaultTrialDays`.

## UI

- **`/administracija/planovi`** — lista svih planova, badge za `kind`.
- **`/administracija/planovi/<id>`** — uređivanje cene, limita,
  `features` (Faza 12 dodaje editor forme, trenutno direktno u bazi).
- **`/administracija/organizacije/<id>/naplata`** — pregled pretplate
  (Faza 5).
- **`/administracija/organizacije/<id>/limiti`** — snapshot iskorišćenosti
  po resursu (Faza 5).

## Testiranje

`src/server/services/plans/plan-features.test.ts`:
- `planHasFeature` za true/false/null/pokvaren oblik.
- `getPlanLimit` prednost kolone nad `features.limits`.
- Proizvoljni ključ (`budgets`).
- Negativne/string vrednosti → `null`.

`src/lib/billing/white-label.test.ts`:
- `features.whiteLabel = true` pobeđuje bez obzira na kod.
- Eksplicitno `features.whiteLabel = false` gasi i legacy kod.

## Migracija postojećih paketa

1. Za svaki postojeći plan u produkciji dodeli `kind` (STANDARD je
   default).
2. Za planove koji već koriste hardkodovani `growth`/`scale` white-
   label dodaj `features.whiteLabel = true` u JSON — tada se legacy
   fallback u `white-label.ts` može ukloniti.
3. Za nove modulske limite (npr. `budgets`) dopuni `features.limits`
   gde treba. Default je neograničeno (`null`).

Promene su čisti update-ovi `saas_plan` tabele; nema DDL-a izvan
Faze 9 migracije.
