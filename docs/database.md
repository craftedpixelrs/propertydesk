# Database

## Engine

Postgres 16 via the `pg` adapter. The live VPS uses **Supabase**
(pooled `DATABASE_URL` + direct `DIRECT_URL`). Local can be the same
project, a second Supabase project, or Docker Postgres — see
[`environments.md`](./environments.md). Neon is supported as any other
Postgres URL; it is not the current production host.

## Schema Source

The authoritative schema is [`prisma/schema.prisma`](../prisma/schema.prisma).
Migrations live under `prisma/migrations/`. Domain models:

| Domain | Models |
|--------|--------|
| **Auth (Better Auth core)** | `User` (+ `loginFailedAttempts` / `loginLockLevel` / `loginLockedUntil`), `Session`, `Account`, `Verification`, `Organization`, `Member`, `Invitation` |
| **Tenant profile / billing** | `OrganizationProfile`, `SaaSPlan` (investor SKUs + hidden `partner` for agencies), `OrganizationSubscription` |
| **Platform** | `AuditLog`, `Notification`, `SystemHealthCheck` |
| **Inventory** | `Project`, `Building`, `Entrance`, `Floor`, `Unit`, `UnitPriceHistory`, `UnitStatusHistory` |
| **CRM** | `Buyer` (+ `jmbgEnc`/`jmbgHash`, `identityNumberEnc`/`identityNumberHash`, `taxIdEnc`/`taxIdHash` — column-level enkripcija), `BuyerKycChecklist`, `BuyerInterest`, `Activity`, `Task`, `LeadSource` |
| **Reservations** | `Reservation`, `ReservationStatusHistory`, `ReservationRequest` |
| **Agencies** | `AgencyConnection` (+ `referralCode`), `AgencyProjectAccess`, `AgencyUnitAccessOverride`, `AgencyBuyerRegistration`, `AgencyCommissionRule`, `AgencyConnectionRequest` |
| **Sales** | `Sale` (+ `contractStatus`, `vatMode`, `taxAmount`, `taxPayer`, `SaleHandover`), `SaleStatusHistory`, `SaleSettlementLine`, `SaleContractTemplate`, `BuyerNotice`, `OrgMessageTemplate` |
| **Payments** | `PaymentPlan`, `PaymentInstallment`, `Payment`, `PaymentPlanTemplate`, `PaymentPlanTemplateItem` |
| **Documents** | `Document` (+ `encryptedDek` za envelope-enkripciju osetljivih kategorija; categories now include `KYC`) |
| **Commissions** | `Commission` |
| **Sharing** | `ShareLink` — opaque public-share tokens for `/p/[token]` pages |
| **Collaboration** | `Comment` — threaded comments + `@mentions` on Buyer/Sale |
| **Floor plans** | `FloorPlanArea` — SVG polygons overlaying `Floor.floorPlanUrl` |

`SaaSPlan.code = partner` is a **row**, not a migration. Seed and
`scripts/apply-agency-partner-data.cjs` upsert it. Agency orgs point
their subscription at that plan. Do not add a Prisma migration for it.

## Money & Money-Like Columns

Every money column is `Decimal(14, 2)`. Every `pct` column is
`Decimal(6, 3)`. Area columns are `Decimal(10, 2)`. **Never** compute
money in JavaScript floats — use the helpers in
[`src/lib/formatters/money.ts`](../src/lib/formatters/money.ts).

## Concurrency Guards

- `sale_unit_active_uniq` — partial unique index on `sale(unitId)` where
  `status <> 'CANCELED'`. Ensures at most one active sale per unit.
- `reservation_unit_active` — partial unique index on `reservation(unitId)`
  where `status IN ('REQUESTED','APPROVED')`. Ensures at most one active
  reservation per unit.
- `reservation_request(unitId, status)` — plus service-layer guard —
  ensures at most one `PENDING` public reservation request per unit.
  Overlapping `PENDING` requests are the source of many double-book
  bugs, so `createReservationRequest` runs the check inside its own
  serialisable transaction.
- `version` columns on `Sale`, `Unit`, `Reservation` enforce optimistic
  locking at the service layer.

## Phase 6 migrations (visual & sales layer)

The 2026-08 visual/sales layer expansion added:

- `document.sortOrder`, `document.isCover` — photo gallery ordering and
  cover selection (migration `20260808014500_document_gallery_fields`).
- `organization_profile.onboardingCompletedAt` / `onboardingDismissedAt`
  — persistence for the setup wizard (`..._onboarding`).
- `share_link` table — public share tokens (`..._share_links`).
- `comment` table with `mentionedUserIds TEXT[]` — comments and
  @mentions (`..._comments`).
- `floor_plan_area` table — polygon overlays for interactive floor
  plans (`..._floor_plan_areas`). Polygons are stored as JSONB arrays of
  `{ x, y }` in the [0,1] fractional coordinate space.

## Phase 7 migrations (payment plan templates + floor plan uploads)

- `payment_plan_template` and `payment_plan_template_item` tables
  (`20260811010000_payment_plan_templates`). Two scopes:
  organisation-wide (`projectId IS NULL`) and project-level. Percentages
  must sum to exactly 100 with a 0.001% tolerance.
- New enum `DueDateAnchor` (`CONTRACT` / `HANDOVER` / `CUSTOM_OFFSET`)
  drives due-date resolution when a template is applied to a sale.
- `document.category` gained `KYC` — used by Faza 8.2 buyer KYC but
  scaffolded in this migration to avoid an enum-widening lock later.
- `floor.floorPlanUrl` is now editable through the floor-plan uploader
  on `/projekti/[id]` (no schema change — column already existed).

## Phase 8.1 migrations (sales cycle closure)

- `sale_contract_template` table — reusable pre-contract / contract
  HTML templates with `{{var}}` placeholders. `kind` uses the new
  `SaleContractKind` enum (`PRE_CONTRACT` / `CONTRACT`).
- `sale.contractStatus` (`SaleContractStatus` enum:
  `NONE` / `GENERATED` / `SENT` / `SIGNED` / `CANCELED`),
  `sale.contractSentAt`, `sale.contractSignedAt`,
  `sale.contractTemplateId` (soft FK — no cascade so template deletion
  doesn't retro-actively rewrite history).
- `reservation_request` table — public online reservation with IPS QR
  deposit. See [`docs/reservation-requests.md`](./reservation-requests.md).
- `reservation.referralCode` — mirrored from the incoming
  `ReservationRequest` when the flow originated from a referral link.
- `project.landCost`, `project.constructionCost`,
  `project.marketingCost`, `project.otherCost`, `project.budgetNote`
  — nullable Decimal(14,2) columns used by `computeProjectPnl`.

## Phase 8.2 migrations (Serbia compliance)

- `buyer_kyc_checklist` table — one row per Buyer, four boolean flags
  (`idFrontOk`, `idBackOk`, `addressProofOk`, `taxCertOk`) plus
  `reviewedAt` / `reviewedByUserId`. See [`docs/kyc.md`](./kyc.md).
- `buyer.jmbg`, `buyer.identityNumber`, `buyer.taxId` (PIB),
  `buyer.entityType` (`NATURAL` / `LEGAL`), `buyer.legalName`,
  `buyer.addressLine1`, `buyer.city`, `buyer.postalCode`,
  `buyer.country`. All nullable so existing rows stay valid.
- `buyer.anonymizedAt` — set when personal fields are wiped. Null
  until then. Migration `20260923180000_buyer_anonymized_at`.
- `sale.vatMode` (`SaleVatMode` — `NEW_BUILD_10` / `SECONDARY_MARKET_2_5` /
  `NONE`), `sale.taxAmount` (`Decimal(14,2)`), `sale.taxPayer`
  (`SaleTaxPayer` — `BUYER` / `SELLER`). Automatically populated by
  `computeSaleTax` when both `vatMode` and `finalPrice` are set.

## Phase 8.3 migrations (growth + monitoring)

- `agency_connection.referralCode` — unique 8-char short id.
  Auto-generated on first "Rotate" action in the agency profile card.
- `project.publicMicrositeEnabled`, `project.publicMicrositeSlug`
  (unique) — opt-in public project sites at `/p/projekat/[slug]`. Slug
  falls back to the internal project `slug` when null.

## Agency network catalog (2026-08-30)

- `organization_profile.verificationStatus`
  (`UNVERIFIED` / `PENDING` / `VERIFIED` / `REJECTED`) plus
  `verifiedAt`, `verifiedByUserId`, `verificationNote`. Existing
  `AGENCY` rows were backfilled to `VERIFIED` (they only existed via
  invite or admin).
- `project.networkCatalogEnabled` — opt-in teaser listing for the
  verified agency network. Independent of the public microsite.
- `agency_connection_request` — agency-initiated partnership request.
  Partial unique index on `(agencyOrganizationId, investorOrganizationId)`
  where `status = PENDING`. Accept creates/reactivates
  `agency_connection`; it does not replace the investor invite flow.
- `system_health_check` table — result rows from the weekly backup
  verifier and future automated checks. Enum `SystemHealthCheckKind`:
  `BACKUP_VERIFY` / `DB_MIGRATE_STATUS`. Enum
  `SystemHealthCheckStatus`: `OK` / `FAIL`.

## Phase 12 migrations (Nivo 1 enkripcija)

Decembar 2026. Column-level AES-256-GCM za osetljiva polja i
envelope enkripcija za osetljive dokumenta. Detalji:
[`docs/security/data-encryption.md`](./security/data-encryption.md).

- `20261218090000_encryption_foundation` — dodaje nullable kolone:
  - `buyer.jmbgEnc` / `jmbgHash`, `identityNumberEnc` / `identityNumberHash`,
    `taxIdEnc` / `taxIdHash`.
  - `billing_bank_account.accountNumberEnc`, `ibanEnc` / `ibanHash`,
    `swiftBicEnc`.
  - `project_party.taxIdEnc` / `taxIdHash`, `ibanEnc` / `ibanHash`.
  - `document.encryptedDek`.
  - Indeksi `(organizationId, *Hash)` za equality lookup bez
    dekripcije.

Backfill za postojeće redove: `pnpm db:backfill:encryption`.

## Phase 11 migrations (MANAGER module — upravnici zgrada)

All new models carry `organizationId` and FK to it with
`onDelete: Cascade`. Full module runbook:
[`docs/upravnici.md`](./upravnici.md).

**Core registry**

- `managed_building` — `(organizationId, code)` unique; `status`
  (`ACTIVE` / `ARCHIVED`), `floors`, `construction_year`,
  `cadastre_number`.
- `building_entrance_section` — subdivision inside a building
  (entrance / stairwell).
- `managed_unit` — a flat / garage / storage. `(organizationId,
  buildingId, code)` unique. `ManagedUnitType` enum:
  `APARTMENT / GARAGE / PARKING_SPACE / STORAGE / COMMERCIAL / OTHER`
  (no `HOUSE` — mapped via `UNIT_TYPE_MAP` from investor `Unit.type`
  on handover). `participationShare` is the weight used for assembly
  voting and (optionally) tariff-by-share dues.
- `building_person` — plain contact row (name / email / phone /
  address). **Never** stores JMBG, `identityNumber`, or `taxId`.
- `unit_ownership` — M-N `managed_unit` ↔ `building_person` with
  `share`, `startedAt`, `endedAt`. A current owner has `endedAt =
  null`. Rotating owners is a two-step: close old row, insert new.

**Finance**

- `dues_tariff` — base per-period charges. `scope` is
  `BUILDING / ENTRANCE / UNIT_TYPE`; `basis` is
  `FIXED_PER_UNIT / PER_M2 / PER_SHARE`.
- `dues_charge` — generated monthly obligation.
  `(unitId, periodYear, periodMonth, tariffId)` unique; this is the
  idempotency key that lets the cron job rerun safely.
  `reference` is a 14-digit model-97 string, deterministic from the
  row cuid.
- `dues_payment` — recorded or imported inflow.
  `(organizationId, bankStatementRowId)` is unique when matched.
  `reversedAt` + `reversedBy` keeps a soft reversal trail.
- `dues_adjustment` — per-unit correction outside the monthly tariff.
  Positive amount increases debt, negative amount is a credit. Included
  in the debtor balance and on `/zgrade/[id]/delovi/[unitId]`.

**Maintenance**

- `supplier` — katalog izvođača, nije `User`. `buildingId` null znači
  celu firmu (tako UI i snima). Na prijavi je `supplierId`.
- `maintenance_ticket` — `(organizationId, code)` unique, code in
  `BLD-00001` format. `status` enum
  `OPEN / TRIAGED / IN_PROGRESS / AWAITING_PARTS / COMPLETED / CANCELED`.
  `fund` enum `CURRENT_MAINTENANCE / INVESTMENT_FUND / OTHER`.
- Fotografije i ostali prilozi prijave su redovi u `document`
  (`entityType = MaintenanceTicket`), ne posebna tabela.
- `maintenance_work_entry` — evidencija rada na prijavi (šta je
  urađeno), odvojeno od `maintenance_ticket_history`.
  `visibleToResident` podrazumevano `true`; `false` ostaje interno.
- `building_expense` — written automatically when a ticket is
  `COMPLETED` with `actualCost`, or recorded manually. Powers the
  "Troškovi po fondu" report.

**Assemblies**

- `assembly` — one meeting. `status`
  `SCHEDULED / OPEN_FOR_VOTING / COMPLETED / CANCELED`.
  `presentShare` and `quorumMet` are stored when voting closes.
  Quorum is more than half of the building's `participationShare`.
- `assembly_attendance` — one row per unit (`IN_PERSON / ELECTRONIC / PROXY`).
  A vote upserts this row. Presence is what quorum counts.
- `assembly_invitation` — one row per owner each time an invite email is sent.
- `agenda_item` — ordered agenda entries. `voteKind` is
  `DECISION / INFORMATION / ELECTION`. `majority` is
  `SIMPLE / ABSOLUTE / TWO_THIRDS`. Relation on `Assembly` is
  `items` (not `agenda`). Information items are not voted.
- `assembly_vote` — `(agendaItemId, unitId)` unique. `weight` is a
  snapshot of `managed_unit.participationShare` at vote time.
  Only a current `OWNER` can cast from the resident portal.
- When voting closes, `agenda_item.resultSummary` freezes the counts.
  Decisions fail when `quorumMet` is false.

**Notices + documents**

- `building_notice` — draft while `publishedAt` is null. Delivery
  counter is `emailDeliveredCount`. `channel` is
  `PORTAL_ONLY / PORTAL_AND_EMAIL / EMAIL_ONLY`. `audience` is
  `ALL / BY_ENTRANCE / BY_UNIT_TYPE / SPECIFIC_UNITS`, and
  `audienceParams` is JSON (`entranceIds[]`, `unitTypes[]`, `unitIds[]`).
  Optional `assemblyId` / `ticketId` link the notice to that event.
  `originKey` is unique per organization so the same event is posted once.
  `resolveNoticeUnitIds()` and `noticeVisibleOnPortal()` are what the
  email sender and `/stanar/obavestenja` both use.
- Zgradni dokumenti žive u opštoj `document` tabeli. Veza je
  `entityType` + `entityId`: `ManagedBuilding`, `ManagedUnit`,
  `MaintenanceTicket` ili `Assembly`. Kategorije su `BUILDING`,
  `TICKET`, `ASSEMBLY`, `DUES`, `OTHER`, `INVOICE`. Soft-delete flag;
  the daily purge job honours it. `RESIDENT_SHARED` na zgradi, stanu
  i skupštini vidi stanar te zgrade. Prilog prijave vidi podnosilac
  i stanar stana na koji je prijava vezana, i kad je fajl `INTERNAL`.
  `uploadedByUserId` je nullable sa FK-om `SetNull`; `uploadedByPersonId`
  (`SetNull` FK na `BuildingPerson`) hvata uploade iz portala za stanare.
- `dues_reminder_log` — audit svake stvarno poslate opomene za
  uplatnicu (`chargeId`, `email`, `sentAt`). Koristi se za cooldown
  dedupe u `sendDuesReminders` (default 7 dana). `(organizationId,
  sentAt)` je indeks nad kojim radimo filter.

**Resident portal**

- `resident_access` — the single source of truth for a resident's
  identity. `id` is the opaque cuid used in the signed cookie
  `pd_resident`. Status enum
  `PENDING / ACTIVE / REVOKED / EXPIRED`. Revocation flips `status`
  so the next request fails cookie verification. Residents are
  **not** `User` rows.
- `resident_access_unit` — M-N between a resident and the units they
  can see (one resident may own multiple flats across buildings).

**Investor → manager handover**

- `building_handover_request` — the only cross-tenant row.
  `(investorOrganizationId, managerOrganizationId, projectId)` unique
  when `status = PENDING`. Accept is a single transaction that copies
  structure (`Unit` → `ManagedUnit`, with `sourceUnitId` back-pointer)
  and ownership (`Buyer` → `BuildingPerson` + `UnitOwnership`). Only
  sales in `PAID` / `HANDED_OVER` seed ownership. **JMBG /
  `identityNumber` / `taxId` are never copied.** See
  [`docs/obrada-podataka.md`](./obrada-podataka.md).

**Enum additions**

- `OrganizationType` adds `MANAGER`.
- `SaaSPlan.audience` (`INVESTOR / AGENCY / MANAGER / ANY`) picks
  which signup / admin surface a plan shows up on.
- New organization roles: `MANAGER_OWNER`, `MANAGER_ADMIN`,
  `MANAGER_ACCOUNTANT`, `MANAGER_TECHNICIAN`, `MANAGER_VIEWER`.

## Composite Indexes

Every tenant-scoped list query filters on `organizationId`. The schema
includes composite indexes like `(organizationId, status)`,
`(organizationId, createdAt)`, and status/date pairs so the planner
never has to fall back to sequential scans. Faza 8 added:

- `reservation_request (organizationId, status, expiresAt)` — powers
  the expiry job.
- `reservation_request (unitId, status)` — powers the concurrency
  guard.
- `sale_contract_template (organizationId, kind, isActive)`.
- `payment_plan_template (organizationId, projectId)`.
- `system_health_check (kind, runAt)` — recent-first health lookups.

## Login lockout (`User`)

Three wrong passwords escalate the lock: 30 minutes → 1 hour → 6 hours →
12 hours → 24 hours → **suspended** (`loginLockLevel = 6`) until a
SUPER_ADMIN unlocks the account in `/administracija/korisnici` or via
SQL:

```sql
UPDATE "user"
SET "loginFailedAttempts" = 0,
    "loginLockLevel" = 0,
    "loginLockedUntil" = NULL
WHERE email = 'user@example.com';
```

A successful sign-in also clears the ladder. Timed locks do not
increment while `loginLockedUntil` is still in the future.

## Migrations

```bash
# Apply pending migrations locally
pnpm prisma migrate deploy

# Create a new migration in dev (writes SQL + regenerates the client)
pnpm prisma migrate dev --name descriptive_name

# Reset the DB (⚠ destructive)
pnpm prisma migrate reset --force
```

### Recovering from a partially applied migration

If `prisma migrate deploy` fails with `P3018` (e.g. an enum or table
already exists because the schema change was applied out-of-band), do
**not** hand-edit the migration SQL. Instead:

```bash
# Mark the migration as successfully applied without re-running it.
pnpm prisma migrate resolve --applied <migration-id>

# Or, if the schema change was rolled back at the DB level:
pnpm prisma migrate resolve --rolled-back <migration-id>
```

Then re-run `prisma migrate deploy`. This is how the
`20260811010000_payment_plan_templates` migration was recovered on
the Supabase deployment when its `DueDateAnchor` enum was already
present.

## Prisma Client Generation

`pnpm prisma generate` regenerates `@prisma/client`. Runs automatically
via `postinstall`. In Docker it runs during the build stage so the
runtime image ships with the generated engine. The Docker `runner`
stage additionally stages a flat `/prisma-cli/node_modules` tree so
`prisma migrate deploy` can run inside the production image — see the
Dockerfile comments for the reasoning.
