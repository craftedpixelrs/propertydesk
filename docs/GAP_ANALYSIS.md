# GAP Analysis — PropertyDesk modularizacija

Status funkcionalnosti merjen je iz audita (22. decembar 2026.). Svaki
red sadrži polja traženja projekta: naziv, trenutno stanje, fajlove,
ciljni modul, potrebne izmene, prioritet (P1 = blokira module, P2 =
blokira potpunost modula, P3 = optimizacija), rizike, zavisnosti i
kriterijume prihvatanja.

Statusi (fiksirana paleta):

- `IMPLEMENTED` — postoji i radi
- `PARTIALLY_IMPLEMENTED` — delimično
- `MISSING` — ne postoji
- `REFACTOR_REQUIRED` — postoji, traži reorganizaciju
- `BUG_DETECTED` — postoji ali ima grešku
- `DUPLICATED` — ista stvar na više mesta

Ciljni moduli: `core`, `sales`, `projects`, `finance`, `manager`
(zatečen), `platform` (Super Admin).

## 1. Core — autentifikacija i organizacije

| # | Funkcionalnost | Status | Modul | Fajlovi | Prioritet |
| --- | --- | --- | --- | --- | --- |
| C1 | Autentifikacija (sesije, lockout, rate limit) | `IMPLEMENTED` | core | `src/server/auth/auth.ts`, `session.ts` | P2 ispravke |
| C2 | 2FA sa TOTP | `PARTIALLY_IMPLEMENTED` | core | `src/server/services/security/two-factor-policy.ts` | P2 — `loadUserContext` zaobilazi 2FA gate |
| C3 | Organizacije + tipovi (INVESTOR/AGENCY/MANAGER) | `IMPLEMENTED` | core | `prisma/schema.prisma` L233-376 | — |
| C4 | Članstvo i uloge | `BUG_DETECTED` | core | `src/server/services/organization-admin.service.ts:363-393` | P1 — deaktiviran član i dalje ima pristup |
| C5 | Role matrix (22 uloge, 137 permisija) | `IMPLEMENTED` | core | `src/server/permissions/roles.ts`, `access-control.ts` | — |
| C6 | Role permission overrides | `PARTIALLY_IMPLEMENTED` | core | `src/server/services/permissions/role-overrides.service.ts` | P3 — override je globalni, ne per-org |
| C7 | Centralizovana autorizacija | `REFACTOR_REQUIRED` | core | `src/server/permissions/require.ts:67-147` | **P1 — glavni cilj Faze 3** |
| C8 | Multi-tenant izolacija (manual filteri) | `BUG_DETECTED` | core | manager tickets, tasks, comments, upload | **P1 — Faza 3** |
| C9 | Audit log | `PARTIALLY_IMPLEMENTED` | core | `src/server/audit/audit.ts`, `src/app/(dashboard)/administracija/revizija` | P2 — tenant view, module/feature/integration akcije |
| C10 | Globalna pretraga (cmdk) | `PARTIALLY_IMPLEMENTED` | core | `src/server/services/search.service.ts`, `command-palette.tsx` | P2 — filtrira po modulu u Fazi 10 |
| C11 | Notifikacije (in-app + email) | `PARTIALLY_IMPLEMENTED` | core | `src/server/services/notifications.service.ts` | P3 — korisnička podešavanja i kanali |
| C12 | Lokalizacija (sr-Latn, en) | `PARTIALLY_IMPLEMENTED` | core | `src/lib/i18n/**` | P3 — stanar portal nema i18n |
| C13 | Dokumenti (biblioteka, deljenje, soft delete, encryption) | `IMPLEMENTED` | core | `src/server/services/documents.service.ts`, `src/server/storage` | — |
| C14 | Verzije dokumenata | `MISSING` | core | — | P3 (Faza 6 uvodi za PGD) |
| C15 | Komentari (polimorfni) | `PARTIALLY_IMPLEMENTED` | core | `src/server/services/comments/comments.service.ts` | P2 — samo Buyer/Sale/ProjectStep |
| C16 | Pozadinski poslovi (cron + verify secret) | `PARTIALLY_IMPLEMENTED` | core | `src/server/jobs/index.ts`, `definitions.ts` | P1 — Faza 3 dodaje per-modul filter |
| C17 | Webhook framework | `MISSING` | core | samo `src/app/api/webhooks/viber` | P3 — generički signed webhook |

### Core — potrebne izmene (sažetak)

- **Faza 2:** `src/modules/` + manifesti; ESLint granice; tabele
  `organization_module`, `platform_feature_flag`, itd.
- **Faza 3:** proširenje `requirePermission` sa koracima
  modul/feature/limit; popravke C4, C7, C8, C16.

### Core — rizici i kriterijumi

- Rizik: proširenje `requirePermission` dira svih 182 poziva.
  Mitigacija: kompatibilan potpis + `shadow` režim.
- Prihvatanje: svih 250 ruta mapirano na (modul, feature) ili listu
  javnih; test manifesta-ruta prolazi; deaktiviran član dobija 403
  u testu.

## 2. Sales — prodaja i agencije

| # | Funkcionalnost | Status | Fajlovi | Prioritet |
| --- | --- | --- | --- | --- |
| S1 | Projekat, objekti, ulazi, spratovi | `IMPLEMENTED` | `src/server/services/structure.service.ts`, `units.service.ts` | — |
| S2 | Jedinice (sve vrste), status machine | `IMPLEMENTED` | `units.service.ts`, `status-transitions.ts` | — |
| S3 | Cenovnici i istorija cena | `PARTIALLY_IMPLEMENTED` | `UnitPriceHistory`, PDF cenovnik | P3 (price list entity) |
| S4 | Interaktivne osnove (viewer) | `PARTIALLY_IMPLEMENTED` | `src/features/floor-plan/floor-plan-viewer.tsx` | P2 — nema editor polygona |
| S5 | CRM kupaca (lead → buyer) | `IMPLEMENTED` | `src/server/services/buyers.service.ts` | — |
| S6 | Komunikacioni log (Activity, BuyerNotice) | `PARTIALLY_IMPLEMENTED` | `activities.service.ts`, `BuyerNotice` | P3 — ujediniti |
| S7 | KYC kupaca | `IMPLEMENTED` | `src/server/services/buyers/kyc.service.ts` | P2 — dokumentacija kaže da blokira ugovor, kod ne |
| S8 | Ponude | `PARTIALLY_IMPLEMENTED` | `src/server/pdf/service.tsx`, ShareLink | P3 — bez persist Offer entity-a |
| S9 | Rezervacije (interne + javne) | `BUG_DETECTED` | `reservations.service.ts`, `reservation-requests.service.ts` | **P1** — REQUESTED nikad ne ističe; create-from-request ne atomski |
| S10 | Kapare | `PARTIALLY_IMPLEMENTED` | `Reservation.reservationAmount`, `Sale.depositAmount` | P2 — nije Payment red |
| S11 | Predugovori vs konačni ugovori | `REFACTOR_REQUIRED` | `src/server/services/sales/contracts.service.ts` | P2 — delimo jedan contract lifecycle |
| S12 | Prodaja, status machine | `BUG_DETECTED` | `sales.service.ts:404-458` | **P1** — createSale sa reservationId ostavlja rezervaciju aktivnom |
| S13 | Uplate kupaca | `BUG_DETECTED` | `payments.service.ts:178-246` | **P1** — nema idempotentnosti, nezaključan overpayment check |
| S14 | Planovi otplate + šabloni | `IMPLEMENTED` | `payment-plans.service.ts`, `payment-plan-templates.service.ts` | P2 — extra installment prebacuje cap |
| S15 | Preostali dug | `DUPLICATED` | 6 različitih formula | P2 — jedna formula |
| S16 | Primopredaja stana | `IMPLEMENTED` | `SaleHandover`, `handover.service.ts` | P2 — nije povezana sa statusom |
| S17 | Zapisnik primopredaje | `MISSING` | — | P3 (PDF + potpis) |
| S18 | Klauzule kupcima | `PARTIALLY_IMPLEMENTED` | `Sale.clauseIssuedAt` | P3 |
| S19 | Marketing / mikrosajt / share link | `IMPLEMENTED` | `src/features/marketing/**`, `share-links.service.ts` | — |
| S20 | Website integracija / Public inventory API | `MISSING` | — | P3 |
| S21 | Agencije (connections, access) | `IMPLEMENTED` | `src/server/services/agencies/**` | — |
| S22 | Provizije | `BUG_DETECTED` | `commissions/lifecycle.service.ts` | P2 — ne otkazuje se sa prodajom |
| S23 | Online kapara (IPS QR) | `PARTIALLY_IMPLEMENTED` | `src/server/services/billing/ips-qr/**` | P3 — samo QR + ručna potvrda |
| S24 | Sales dashboard | `BUG_DETECTED` | `dashboard/dashboard.service.ts` | P2 — sabira valute |
| S25 | Sales reporting + export | `BUG_DETECTED` | `reports/reports.service.ts` | P2 — isto, 500-row cap |

### Sales — potrebne izmene

- **Faza 4:** route grupa `(sales)` sa layout guard-om; mapping
  servisa u manifest; popravke S9, S12, S13 (atomic + idempotentnost);
  javne token rute poštuju `MODULE_INACTIVE` tako što ne menjaju URL,
  samo vraćaju 404.

### Sales — rizici i kriterijumi

- Rizik: Sales je 60% koda — proširenje bez regresije.
- Prihvatanje: 100% postojećih Sales testova prolazi; novi testovi
  za S9, S12, S13; e2e scenario (rezervacija → ugovor → uplata)
  prolazi i pod `module=sales` INACTIVE javna ruta vraća 404.

## 3. Projects — tok investicionog projekta

| # | Funkcionalnost | Status | Fajlovi | Prioritet |
| --- | --- | --- | --- | --- |
| P1 | Project entity + status | `IMPLEMENTED` | `prisma/schema.prisma:1160` | — |
| P2 | Šabloni projekta (user editable) | `MISSING` | `src/lib/projects/process-template.ts` je hardkodovan | **P1 — glavni cilj Faze 6** |
| P3 | Faze + kapije odobrenja | `PARTIALLY_IMPLEMENTED` | `phases.service.ts` | P2 — širimo na 18 faza |
| P4 | Podkoraci | `PARTIALLY_IMPLEMENTED` | `process.service.ts:612-614` | P2 — samo jedan nivo |
| P5 | Reordering i custom statuse | `MISSING` | — | P2 |
| P6 | Custom fields | `MISSING` | — | P3 |
| P7 | Zavisnosti zadataka | `MISSING` | — | P2 |
| P8 | Rokovi, planirani/stvarni datum, procenat | `PARTIALLY_IMPLEMENTED` | `ProjectStep` | P2 |
| P9 | Odgovorne osobe + posmatrači | `PARTIALLY_IMPLEMENTED` | `assignedUserId` samo | P2 — watchers |
| P10 | Dokumenti po koraku + required | `PARTIALLY_IMPLEMENTED` | `ProjectStepItem` | P2 — nije enforced na submit |
| P11 | Komentari po koraku | `IMPLEMENTED` | ok | — |
| P12 | Milestones | `MISSING` | — | P2 |
| P13 | Podsetnici (reminders → tasks) | `BUG_DETECTED` | `process-reminders.ts` | P2 — šalje PROJECT_MANAGER-u koji ne može da otvori `/zadaci` |
| P14 | Istorija promena | `PARTIALLY_IMPLEMENTED` | AuditLog | P3 — per-project view |
| P15 | Project Dashboard | `PARTIALLY_IMPLEMENTED` | project detail page | P2 — tabovi |
| P16 | Timeline | `MISSING` | — | P2 |
| P17 | Gantt Chart | `MISSING` | — | P2 |
| P18 | Kanban | `PARTIALLY_IMPLEMENTED` | `src/features/board` | P2 — koristimo za faze/zadatke |
| P19 | Calendar View | `PARTIALLY_IMPLEMENTED` | `src/features/calendar/month-grid.tsx` | P3 — gated by `reservation.read` |
| P20 | List View | `IMPLEMENTED` | — | — |
| P21 | Task Management (project tasks) | `PARTIALLY_IMPLEMENTED` | `Task` gated by `lead.*` | **P2** — Projects dobija svoj task permission layer |
| P22 | Podzadaci | `MISSING` | — | P2 |
| P23 | Checkliste | `PARTIALLY_IMPLEMENTED` | `ProjectStepItem` | P3 |
| P24 | Document Management (versioning) | `MISSING` | — | P3 |
| P25 | Approval Workflows | `PARTIALLY_IMPLEMENTED` | samo phase submit/approve | P2 |
| P26 | Project Reports | `PARTIALLY_IMPLEMENTED` | — | P3 |
| P27 | Praćenje izvođača/dobavljača | `PARTIALLY_IMPLEMENTED` | `ProjectParty` | P2 |
| P28 | Nedostaci i reklamacije | `MISSING` | — | P2 (Faza 14, 16, 18) |
| P29 | Zemljište (parcele, hipoteke, dogovori) | `PARTIALLY_IMPLEMENTED` | `src/server/services/projects/land.service.ts` | **P1** — SellerPayments double-count bug |
| P30 | Priključenja na komunalne mreže | `PARTIALLY_IMPLEMENTED` | samo template koraci | P2 |
| P31 | Permits (lokacijski uslovi, PGD, PZI, građevinska, upotrebna) | `PARTIALLY_IMPLEMENTED` | decision polja na koraku | P2 |
| P32 | Etažiranje (prag 80%) | `MISSING` | `works` korak samo manuelan | P2 — konfigurabilan prag |
| P33 | Tehnički prijem | `PARTIALLY_IMPLEMENTED` | samo template korak | P2 |
| P34 | Profesionalni upravnik (contractor) | `PARTIALLY_IMPLEMENTED` | samo template korak | P3 |

### Projects — potrebne izmene

- **Faza 6:** novi modeli `ProcessTemplate`, `ProcessTemplatePhase`,
  `ProcessTemplateStep`, `ProcessTemplateItem` + mapping sa
  postojećim `ProjectStep.templateKey` i `ProjectPhase.phaseKey`.
  Seed sistemskog šablona iz postojećih konstanti. Postojeći
  projekti nastavljaju da rade (fallback: ako nema templateId,
  koristi stari hardkodovani šablon).
- Gantt kroz `@visx/gantt` ili sopstvena SVG komponenta (bez
  dodavanja velikih zavisnosti, u skladu sa `package.json` smernicama).

### Projects — rizici i kriterijumi

- Rizik: zamena hardkodovanog šablona može da zbuni postojeće
  projekte. Mitigacija: template entry `system-default-v1` sa istim
  ključevima; svi postojeći `ProjectStep.templateKey` i
  `ProjectPhase.phaseKey` mapiraju se 1:1.
- Prihvatanje: svi postojeći projekti otvaraju tok bez izmene UI
  ponašanja; novi projekat može imati custom šablon; test prolazi
  kroz 18 faza iz specifikacije.

## 4. Finance — finansije investicionog projekta

| # | Funkcionalnost | Status | Fajlovi | Prioritet |
| --- | --- | --- | --- | --- |
| F1 | Trošak projekta (ledger) | `IMPLEMENTED` | `ProjectExpense`, `expenses.service.ts` | prelazi u Finance |
| F2 | Uplate troška | `IMPLEMENTED` | `ProjectExpensePayment` | — |
| F3 | Registar dobavljača / izvođača | `IMPLEMENTED` | `ProjectParty` | ostaje u Core (shared partneri) |
| F4 | Kategorije (hardkodovane) | `REFACTOR_REQUIRED` | enum `ProjectExpenseCategory` | P2 — tabela `FinanceCategory` sa seed-om |
| F5 | Troškovni centri | `MISSING` | — | P2 |
| F6 | Budžeti po projektu | `MISSING` | 4 legacy skalara na `Project` | **P1** |
| F7 | Budžeti po fazi | `MISSING` | — | P2 |
| F8 | Planirani troškovi | `MISSING` | — | **P1** — na `ProjectExpense` dodati `plannedAmount` + `plannedDate` |
| F9 | Odobravanje troškova | `MISSING` | — | P2 — status `DRAFT/SUBMITTED/APPROVED/PAID` |
| F10 | Plan vs realizacija | `MISSING` | — | P2 |
| F11 | Ulazne fakture | `PARTIALLY_IMPLEMENTED` | invoice broj na `ProjectExpense` | P2 — model + attachment |
| F12 | Izlazne fakture tenanta | `MISSING` | — | P2 (`FinanceInvoice`) |
| F13 | Avansne uplate | `PARTIALLY_IMPLEMENTED` | — | P3 — advance type na uplati |
| F14 | Obaveze (payables) | `PARTIALLY_IMPLEMENTED` | expense remaining/overdue | P2 — ageing + supplier view |
| F15 | Potraživanja (receivables) | `IMPLEMENTED` | Sales | — (ugovor Sales→Finance) |
| F16 | Rokovi plaćanja | `PARTIALLY_IMPLEMENTED` | due date | P3 — reminders |
| F17 | Cash flow (uliv) | `PARTIALLY_IMPLEMENTED` | `cash-flow.service.ts` | P2 |
| F18 | Cash flow (odliv) | `MISSING` | — | **P1** |
| F19 | Finansijske projekcije | `MISSING` | — | P3 |
| F20 | Profitabilnost projekta | `BUG_DETECTED` | `pnl.service.ts` | P2 — sabira valute |
| F21 | Finansijski izveštaji | `PARTIALLY_IMPLEMENTED` | margin panel | P2 |
| F22 | Export | `PARTIALLY_IMPLEMENTED` | reports CSV/XLSX | P3 |
| F23 | Evidencija poreza | `PARTIALLY_IMPLEMENTED` | TAX kategorija, VAT na prodaji | P3 |
| F24 | Krediti i hipoteke | `PARTIALLY_IMPLEMENTED` | parcel mortgage polja | **P1** — `FinanceLoan` model |

### Finance — potrebne izmene

- **Faza 7:** proširenje `ProjectExpense` (dodati `plannedAmount`,
  `plannedDate`, `approvalStatus`, `approvedByUserId`, `approvedAt`,
  `costCenterId`, `netAmount`, `vatAmount`). Nove tabele
  `FinanceBudget`, `FinanceCostCenter`, `FinanceCategory`,
  `FinanceInvoice`, `FinanceLoan`.
- Finance servis čita Sales kroz ugovor iz Faze 8 (bez direktnog
  importa).
- **Pravilo konverzije valuta** — Faza 7 traži potvrdu (preporuka:
  koristiti `ExchangeRate` middle rate na datum izveštaja; za
  profitabilnost koristiti `ExchangeRate` na datum sale/expense).

### Finance — rizici i kriterijumi

- Rizik: proširenje `ProjectExpense` čita i piše stari servis.
  Mitigacija: sve nove kolone nullable, defaults za postojeće redove.
- Prihvatanje: planirani vs stvarni per kategorija prikazuje se u UI,
  cash flow prikazuje oba smera, test na dvovalutnu profitabilnost
  prolazi.

## 5. Platform — Super Admin + sistemsko

| # | Funkcionalnost | Status | Fajlovi | Prioritet |
| --- | --- | --- | --- | --- |
| A1 | Lista organizacija | `PARTIALLY_IMPLEMENTED` | `administracija/organizacije/page.tsx` | P2 — pager |
| A2 | Organization detail (tabs) | `MISSING` | `administracija/organizacije/[id]` je samo forma | **P1 — Faza 5** |
| A3 | Kreiranje organizacije | `BUG_DETECTED` | `platform/organizations/route.ts:17` | P1 — ne prihvata MANAGER tip |
| A4 | Modules tab | `MISSING` | — | **P1 — Faza 5** |
| A5 | Features tab | `MISSING` | — | **P1 — Faza 5** |
| A6 | Subscription tab | `PARTIALLY_IMPLEMENTED` | `naplata/page.tsx` | P1 — integracija u tab |
| A7 | Usage & Limits tab | `MISSING` | — | **P1 — Faza 5 + 9** |
| A8 | Integrations tab | `MISSING` | — | **P1 — Faza 5 + 8** |
| A9 | Users & Permissions tab | `PARTIALLY_IMPLEMENTED` | `korisnici`, `role` | P2 |
| A10 | Activity Log tab | `PARTIALLY_IMPLEMENTED` | `revizija/page.tsx` | P2 — per-org filter |
| A11 | Impact Preview | `MISSING` | — | **P1 — Faza 5** |
| A12 | Scheduled activation/deactivation | `PARTIALLY_IMPLEMENTED` | `trialStartsAt` (ambigous) | P1 — `scheduledAt` field |
| A13 | Pilot access | `PARTIALLY_IMPLEMENTED` | docs only | P2 — explicit flag |
| A14 | Custom packages | `PARTIALLY_IMPLEMENTED` | plan CRUD | P2 — no per-org custom price |
| A15 | SaaS plan CRUD (full fields) | `PARTIALLY_IMPLEMENTED` | ne izlaže `audience`, manager limits | P1 — Faza 9 |
| A16 | Grace period enforcement | `BUG_DETECTED` | `expire.service.ts:24-35` | P2 |
| A17 | Trial length from plan.defaultTrialDays | `BUG_DETECTED` | hard-coded 30 | P2 |

## 6. Moduli, feature-i i integracije (novo)

| # | Funkcionalnost | Status | Modul | Prioritet |
| --- | --- | --- | --- | --- |
| M1 | Module Registry (tabela, event log, scheduling) | `MISSING` | core | **P1 — Faza 2** |
| M2 | Feature Registry | `MISSING` | core | **P1 — Faza 3** |
| M3 | Integration Registry + outbox | `MISSING` | core | **P1 — Faza 8** |
| M4 | Module Management UI (Super Admin) | `MISSING` | platform | P1 — Faza 5 |
| M5 | Module Switcher (tenant UI) | `MISSING` | core/UI | P2 — Faza 10 |
| M6 | Globalni Overview (modul-aware) | `MISSING` | core/UI | P2 — Faza 10 |
| M7 | Breadcrumbs | `MISSING` | core/UI | P3 — Faza 10 |
| M8 | `MODULE_INACTIVE` 403 response | `MISSING` | core | P1 — Faza 3 |
| M9 | Module boundaries (ESLint) | `MISSING` | core | P2 — Faza 2 |
| M10 | Impact Preview (dependency graph) | `MISSING` | platform | P1 — Faza 5 |

## 7. Testovi i CI

| # | Funkcionalnost | Status | Prioritet |
| --- | --- | --- | --- |
| T1 | Unit testovi sa Prisma mock-om | `IMPLEMENTED` | — |
| T2 | Integracioni testovi nad pravim Postgres-om | `MISSING` | **P1 — Faza 3** (test contain. ili local DB) |
| T3 | E2E anonimni | `PARTIALLY_IMPLEMENTED` | P2 |
| T4 | E2E autentifikovani | `MISSING` | **P1 — Faza 11** |
| T5 | E2E mobilni | `PARTIALLY_IMPLEMENTED` | P2 |
| T6 | CI pipeline | `PARTIALLY_IMPLEMENTED` | P2 — PR trigger, migration dry-run |
| T7 | ESLint nad TS fajlovima | `BUG_DETECTED` | `eslint.config.mjs:30` | **P1 — Faza 2** |
| T8 | Tipka test za authz pipeline | `MISSING` | **P1 — Faza 3** |
| T9 | Tenant isolation test matrica | `MISSING` | **P1 — Faza 11** |

## 8. Zavisnosti između faza

```mermaid
graph LR
  F0[Faza 0 audit] --> F1[Faza 1 arhitektura]
  F1 --> F2[Faza 2 Core registry]
  F2 --> F3[Faza 3 Authz pipeline]
  F3 --> F4[Faza 4 Sales]
  F3 --> F5[Faza 5 Super Admin]
  F4 --> F6[Faza 6 Projects]
  F5 --> F9[Faza 9 paketi i limiti]
  F6 --> F7[Faza 7 Finance]
  F7 --> F8[Faza 8 integracije]
  F8 --> F10[Faza 10 UI]
  F9 --> F10
  F10 --> F11[Faza 11 testiranje]
  F11 --> F12[Faza 12 docs]
```

## 9. Kriterijumi prihvatanja projekta (celokupno)

- Sve kombinacije modula testirane (8 kombinacija + Core only).
- Deaktivacija modula ne briše ni jedan poslovni podatak u testu.
- Ponovna aktivacija ne pravi duplikate.
- Postojeći korisnici zadržavaju pristup funkcijama koje su koristili
  (`GRANDFATHERED` oznaka, verifikovano na kopiji produkcione baze).
- Testovi: 704 postojeća + najmanje 200 novih (manifest, pipeline,
  tenant isolation, integracije).
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` svi
  prolaze čisti.
- `docs/` sadrži svih 15 dokumenata iz specifikacije, i oni
  odgovaraju implementaciji.
