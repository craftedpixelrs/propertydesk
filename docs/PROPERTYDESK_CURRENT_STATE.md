# PropertyDesk — Trenutno stanje (snapshot pre modularizacije)

Dokument fiksira stanje repozitorijuma na početku projekta modularne
arhitekture (`feat/modular-platform`). Napisan je nakon audita i služi
kao polazna tačka za `GAP_ANALYSIS.md` i sve kasnije faze.

- **Datum:** 22. decembar 2026.
- **Grana:** `feat/modular-platform` (parent: `main`, commit `030ccde`).
- **Baseline:**
  - `pnpm lint` — **PASS** (0 upozorenja, 0 grešaka).
  - `pnpm typecheck` — **PASS** (TypeScript `strict`).
  - `pnpm test` — **PASS** (106 fajlova / 704 testa).
  - `pnpm build` — nije pokrenut u ovoj fazi (ide u Fazi 11, nad
    migracijom).

## 1. Tehnološki stack

| Sloj | Izbor |
| --- | --- |
| Framework | Next.js 16 (App Router, React 19, Tailwind 4) |
| Runtime | Node.js 22 |
| Jezik | TypeScript 5.7, `strict` + `noUncheckedIndexedAccess` |
| ORM | Prisma 7 sa `@prisma/adapter-pg` |
| Baza | PostgreSQL (Supabase u produkciji) |
| Auth | `better-auth` (organization + admin + twoFactor + nextCookies) |
| Keš podataka | TanStack Query 5 (provider mounted, čitanje kroz RSC) |
| Testovi | Vitest 4 (jsdom), Playwright 1.61 |
| Monitoring | Sentry `@sentry/nextjs` |
| Deploy | GHCR + VPS + Caddy, `prisma migrate deploy` u CI |
| Paketi | pnpm 10 |

## 2. Repozitorijum ukratko

- 1.116 fajlova u `src`, 258 route handlera (250 u `/api/v1`), 138
  stranica u `(dashboard)`.
- 109 Prisma modela i 93 enuma u jednom fajlu (`prisma/schema.prisma`,
  3.689 linija). 48 migracija, sve aditivne.
- 106 test fajlova sa 704 testa (sve `jsdom`, Prisma mock-ovan).
- 6 Playwright spec-ova (samo anonimni tokovi, nije u CI).

### Direktorijumi od interesa

| Putanja | Uloga |
| --- | --- |
| `src/app/(auth\|dashboard\|marketing\|public\|stanar\|system)` | Route grupe |
| `src/app/api/v1/**` | REST API (250 ruta, verzioniran) |
| `src/features/*` | UI feature paketi (33 direktorijuma) |
| `src/server/services/*` | Poslovna logika (jedini pisac u Prisma) |
| `src/server/{auth,permissions,security,jobs,storage,pdf,audit,monitoring,rate-limit}` | Cross-cutting |
| `src/lib/*` | Pure utility, i18n, validacija |
| `src/components/{ui,app,tables,mobile,forms,charts}` | Deljeni UI |

### Dupli direktorijumi (EN alias → SR ciljna stranica)

Sve EN rute pod `src/app/(dashboard)` su samo `redirect()` stub-ovi u
Serbian pandan. Sales modul će nasloniti novu `(sales)` grupu bez
diranja postojećih SR URL-ova.

## 3. Autentifikacija i autorizacija

- **Sesije:** `better-auth`, 7 dana, kolačić `propertydesk`, 30s cache
  (`src/server/auth/auth.ts:40-100`).
- **Aktivna organizacija:** `getActiveOrganization()` u
  `src/server/auth/session.ts:82-181` (uvek sa DB provere članstva).
- **Super Admin:** `User.role === "SUPER_ADMIN"`.
- **API guard:** `requirePermission(perm)` u
  `src/server/permissions/require.ts:67-147` — jedini mesto gde se
  kontroliše kombinacija sesija → članstvo → status organizacije →
  aktivacija → RESTRICTED allowlist → tip-organizacije setup-gate →
  uloga + override.
- **Trenutno NEMA:** kontrole modula, feature flag-ova, limit sloja
  na svakoj permisiji. Pipeline iz Faze 3 dodaje te korake, bez
  menjanja potpisa `requirePermission`.
- **API omotač:** `apiHandler()` u `src/lib/api/handler.ts` radi
  validaciju, envelope i mapiranje grešaka — **ne radi autorizaciju**.
  Svih 182 od 250 ruta sam poziva `requirePermission` kao prvu
  liniju; 33 rute su van tog obrasca (webhook, javne token rute,
  `requireSuperAdmin`, 2FA setup).
- **Role:** 22 uloge (8 INVESTOR, 4 AGENCY, 5 MANAGER, SUPER_ADMIN,
  4 Property Desk tim), definisane statički u
  `src/server/permissions/roles.ts`. Override sloj u
  `role_permission_override` tabeli.
- **Permisije:** 137 ključeva `resurs.akcija` u
  `src/server/permissions/access-control.ts:14-204`.

## 4. Multi-tenant izolacija

- Ručni `where: { organizationId }` filteri u svakom servisu.
  **Nema** Prisma extension-a ni RLS-a.
- `src/server/db/prisma.ts` je plain `PrismaClient`.
- Osnovni obrazac je `assertXxxOwned(orgId, id)` → mutacija po ID-u.
  Nalazi koji traže ispravku u Fazi 3 (zadaci, kvarovi, komentari,
  upload dokumenta — primaju tuđe ID-jeve bez provere) su u GAP.

## 5. Model baze (pregled)

### Core (organizacija + platforma)

`Organization`, `OrganizationProfile`, `Member`, `Invitation`,
`User`, `Session`, `Account`, `Verification`, `TwoFactor`,
`PlatformSecuritySettings`, `AuditLog`, `Notification`,
`SystemHealthCheck`, `SaaSPlan`, `OrganizationSubscription`,
`SubscriptionExtension`, `Comment`, `Document`, `DocumentShare`,
`ShareLink`, `RolePermissionOverride`, `ExchangeRate`,
`OrganizationViber`, `OrgMessageTemplate`.

### Sales (prodaja + marketing)

`Project` (sadrži polja za mikrosajt i sales start date),
`Building`, `Entrance`, `Floor`, `FloorPlanArea`, `Unit`,
`UnitRoom`, `UnitPriceHistory`, `UnitStatusHistory`, `Buyer`,
`BuyerKycChecklist`, `BuyerInterest`, `Activity`, `Task`,
`Reservation`, `ReservationStatusHistory`, `ReservationRequest`,
`AgencyConnection`, `AgencyProjectAccess`,
`AgencyUnitAccessOverride`, `AgencyConnectionRequest`,
`AgencyBuyerRegistration`, `AgencyCommissionRule`, `Sale`,
`SaleStatusHistory`, `SaleSettlementLine`, `SaleHandover`,
`BuyerNotice`, `PaymentPlan`, `PaymentInstallment`,
`PaymentPlanTemplate`, `PaymentPlanTemplateItem`,
`SaleContractTemplate`, `Payment`, `Commission`.

### Projects (tok projekta)

`ProjectStep`, `ProjectStepItem`, `ProjectPhase`, `ProjectParcel`,
`LandSellerDeal`, `LandDealUnitSwap`, `ProjectParty`.
`ProjectExpense` + `ProjectExpensePayment` su trenutno u Projects,
ali se u Fazi 7 prebacuju kao source-of-truth za Finance (uz
backward kompatibilnost).

### Finance (SaaS naplata!)

`GlobalBillingSettings`, `OrganizationBillingSettings`,
`CompanyBillingProfile`, `BillingBankAccount`, `Invoice`,
`InvoiceItem`, `SubscriptionPayment`, `PaymentAllocation`,
`BankStatementImport`, `BankStatementTransaction`,
`ElectronicInvoiceRecord`, `BillingJobRun`, `BillingSequence`,
`BillingEmailTemplate`.

> **Važna razlika:** postojeći `Invoice` je **platformska faktura
> tenantu za pretplatu**, ne tenant → kupac faktura. Finance modul u
> Fazi 7 uvodi novi model (`FinanceInvoice`, `FinanceObligation`) za
> tenant → spoljašnji svet, bez konflikta imena.

### Manager (Upravnik zgrada) — zatečen modul

`ManagedBuilding`, `BuildingEntranceSection`, `ManagedUnit`,
`BuildingPerson`, `UnitOwnership`, `DuesTariff`, `DuesCharge`,
`DuesPayment`, `DuesAdjustment`, `DuesReminderLog`, `Supplier`,
`MaintenanceTicket`, `MaintenanceTicketHistory`,
`MaintenanceWorkEntry`, `BuildingExpense`, `Assembly`,
`AgendaItem`, `AssemblyVote`, `AssemblyInvitation`,
`AssemblyAttendance`, `BuildingNotice`, `ResidentAccess`,
`BuildingHandoverRequest`.

### Property Desk interni tim (platformski CRM)

`PropertyDeskTeamMember`, `MarketingLead`, `MarketingLeadActivity`,
`MarketingLeadTask`. Nije tenant data — živi na platformi.

## 6. Infrastruktura i operacije

- **CI (`.github/workflows/deploy.yml`):** push na `main` → lint →
  typecheck → format:check → test → build image → `prisma migrate
  deploy` na produkciji → redeploy. **Nema** PR trigera, nema
  staging gate-a, nema backup koraka.
- **Staging** deli bazu sa `demo`.
- **Migracije:** Svih 48 je aditivno. 5 parcijalnih UNIQUE indeksa je
  samo u SQL-u (nije u Prisma šemi), 9 migracija je izmenjeno posle
  prvog commit-a.
- **Encryption foundation:** AES-256-GCM dual-write u toku za
  PII polja (`Buyer.jmbg`, `BankAccount.iban` itd.) + envelope
  encryption za osetljive dokumente (Faze A/B/C deployed, Faza D
  planira drop plaintext kolona 2–5. januar 2027. — **destruktivno**,
  biće usklađeno van ovog projekta).
- **Jobs:** 7 opštih + 7 billing poslova, spoljnim cron-om koji gađa
  `/api/v1/jobs/{name}` sa `CRON_SECRET`. **Ne filtriraju po
  organizaciji / modulu** — Faza 3 dodaje taj sloj.
- **Backup:** oslanjamo se na Supabase default — nije testiran
  restore.

## 7. Tehnički dug koji dodiruje modularizaciju

- **Hardkodovan šablon toka projekta** u
  `src/lib/projects/process-template.ts:40-228` — Faza 6 pomera u
  bazu (template tabele).
- **Hardkodovani kodovi paketa** (`"growth"`, `"scale"`, `"partner"`,
  `"upravnik-*"`) u `src/lib/billing/*`, `src/features/platform-admin/
  new-organization-form.tsx` — Faza 9 uklanja.
- **Tri hardkodovana dashboard izgleda** po tipu organizacije u
  `src/app/(dashboard)/dashboard/page.tsx:69-700` — Faza 10 deli u
  module.
- **Jedna stranica projekta** (`src/app/(dashboard)/projekti/[id]/
  page.tsx`, 505 linija) meša Projects/Sales/Finance — Faza 10 deli
  u tabove.
- **Dva modela zadataka** (`Task`, `MarketingLeadTask`), **dva
  registra kontakata** (`ProjectParty`, `Supplier`), **dve knjige
  troškova** (`ProjectExpense`, `BuildingExpense`), **dve Kanban
  implementacije** — zadržavaju se kao zasebne tabele (Manager ima
  svoju domenu), ali servisi dele ugovor.

## 8. Šta je van opsega ovog projekta

- Rotacija `deploy/env.production.template` kredencijala (iz audita)
  — zasebno, operativno pitanje.
- Phase D plana enkripcije (drop plaintext kolona 2–5. januar 2027)
  — destruktivno; tražiće se posebna potvrda i koordinirano izdanje.
- Promena CI/CD procesa (migracije pre backupa, nedostatak PR gate-a)
  — preporuke se dokumentuju u `MIGRATION_PLAN.md`, ali promena ide
  uz vaše odobrenje.
- Zakonska usklađenost kao računovodstveni sistem (Finance modul je
  jasno obeležen kao interni finansijski alat, ne fiskalni).
