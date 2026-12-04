# Business Rules

## Inventory

- Every unit belongs to a project. Optional entrance / floor scopes.
- `Unit.status` transitions go through **`UnitStatusService.transition()`**
  which appends a `UnitStatusHistory` row. Direct writes are forbidden.
- Valid statuses: `PLANNED`, `AVAILABLE`, `RESERVED`, `SOLD`, `HELD`,
  `ARCHIVED`.
- Price changes go through `updatePrice()` which appends
  `UnitPriceHistory` and records the actor. A changed base price
  requires `priceChangeReason`.

## Reservations

- One active reservation per unit (unique partial index on statuses
  `REQUESTED` and `APPROVED`).
- On `create`, the unit's status transitions to `RESERVED` (if not
  already) and the reservation carries `sourceType` (`INTERNAL` or
  `AGENCY`) + `agencyOrganizationId` when applicable.
- Actions: `approve`, `reject`, `cancel`, `expire`, `convert`. All are
  transactional and idempotent (repeating a completed action is a
  no-op that still returns 200).
- `expire` runs from cron `POST /api/v1/jobs/expire-reservations`.

## Online reservation requests (Faza 8.1 A2)

- A public visitor can submit a reservation via `/p/[token]` when the
  share link is active and the unit is `AVAILABLE`. The endpoint
  `POST /api/v1/public/share/:token/reserve` is rate-limited
  (5 attempts / 10 minutes per IP and token, plus 20 / hour per
  token) and validated with a strict Zod schema.
- Creating the request:
  1. Transitions the unit to `ON_HOLD` (not `RESERVED`).
  2. Generates an IPS QR PNG for the deposit when a payee account
     exists (see [`docs/billing/ips-qr.md`](./billing/ips-qr.md#reservation-deposits)
     and [`docs/reservation-requests.md`](./reservation-requests.md)).
  3. Stores `ipsReference` and `ipsQrPngPath` on the row.
  4. Emails the visitor plain text: payee, account, amount, reference,
     and the 48-hour deadline. The email includes the URL of the IPS QR
     image. The investor is not emailed.
- On `confirm`, the investor's action materialises a `Reservation` in
  `REQUESTED` and emails the visitor again (text, same payment lines).
  The unit stays `ON_HOLD` until someone approves the reservation.
- On `decline`, or when a stale request is expired, the unit returns
  to `AVAILABLE` only if no other live `PENDING` request remains.
- `expiresAt` is 48 hours. Cron `expire-reservation-requests` runs
  every 15 minutes. Opening the requests list still expires stale rows.
  The applicant is not emailed about expiry.

## Buyers

- Phone + email are normalized (`normalizePhone`, `normalizeEmail`)
  before write. Duplicate detection matches on the normalized value.
- Duplicate warning is a **non-blocking** response — the user must
  confirm to proceed.
- **KYC** (Faza 8.2 B1): each Buyer has a `BuyerKycChecklist` (id
  front + back, address proof, tax certificate). Ugovor generation is
  soft-blocked until the checklist is complete. See
  [`docs/kyc.md`](./kyc.md).
- **Legal entities**: `entityType = LEGAL` unlocks `legalName` +
  `taxId` (PIB) inputs; natural persons fill `jmbg` +
  `identityNumber`. Both variants feed the contract template
  placeholders (`{{buyer.jmbg}}`, `{{buyer.pib}}`, …).

## Sales

- One active sale per unit — unique partial index on `unitId` where
  `status <> 'CANCELED'`.
- Contract price is computed decimal-safely from `listPrice - discount`.
- Commission is **snapshotted** at contract time using the deterministic
  precedence resolver: unit+agency → project+agency → connection
  default → project default.
- Reservation conversion updates the reservation status to `CONVERTED`
  and the unit status to `SOLD` in one transaction with the new sale.
- Cancellation preserves history; there are no destructive deletes.
- **VAT / RPI mode** (Faza 8.2 B2): every Sale carries `vatMode`
  (`NEW_BUILD_10` — 10% PDV, `SECONDARY_MARKET_2_5` — 2.5% porez na
  prenos apsolutnih prava, or `NONE`) and `taxPayer` (`BUYER` /
  `SELLER`). `computeSaleTax` derives `taxAmount` from `finalPrice`
  and stores it back on the row. The values are surfaced on the sale
  detail card and injected into contract PDFs as `{{tax.*}}`
  placeholders.
- **Contract generation** (Faza 8.1 A1): pressing "Generiši ugovor"
  loads the latest `SaleContractTemplate` of the requested `kind`
  (`PRE_CONTRACT` / `CONTRACT`), applies the placeholders, renders a
  PDF via `react-pdf`, uploads the file as a `Document` with
  `category = SALE`, and sets `sale.contractStatus = GENERATED` +
  `contractTemplateId`. Follow-up actions transition
  `GENERATED → SENT → SIGNED` with matching timestamps and audit rows.
  `mark-signed` requires `documentId` of a file already stored on that sale.
  Cancellation goes to `CANCELED` (never deletes the file).
- **Handover** (`SaleHandover`): keys, meter readings, defects, attendees.
  Photos stay as sale documents. Completing the checklist stamps who finished it.
- Status history keeps `changedByUserId`. The sale page shows that name.
- A buyer page at `/p/kupac/[token]` needs no account. It lists installments,
  payment instructions, an IPS QR when the currency is RSD, buyer-visible
  documents, and accepts a proof upload (PDF, JPG, PNG).
- Buyer emails (installment reminder, payment receipt, reservation expiring)
  are sent once per event. An optional extra paragraph lives on
  `OrgMessageTemplate`, edited under organization settings.
- **Final settlement** (`SaleSettlementLine`): shown when the sale is
  `PAID` or `HANDED_OVER` and non-reversed payments cover `finalPrice`.
  Lines are deductions or surcharges (preset or custom). They do not
  rewrite `finalPrice`, the payment plan, or recorded payments.
  Settled = contracted − deductions + surcharges. The difference versus
  paid is what the buyer still owes, or a refund. Max 40 lines.
  Audit: `sale.settlement_line_added` / `sale.settlement_line_removed`.

## Payment plans & payments

- A `PaymentPlan` template creates `PaymentInstallment` rows totalling
  the sale amount (Decimal tolerance ±0.02).
- Recording a payment updates:
  1. `PaymentInstallment.paidAmount` and status (`OVERDUE`/`PAID`).
  2. `PaymentPlan.status` if all installments are paid.
  3. `Sale.status` if the plan is completed.
- Reversals never delete a payment. They create a paired negative record
  with a mandatory reason. Overpayment is blocked at the service level.

### Payment plan templates (Faza 7)

- `PaymentPlanTemplate` blueprints live in `/podesavanja/planovi-otplate`
  (org-wide) and `/projekti/[id]` → **Planovi otplate**
  (project-level override).
- Items are stored in percentages (must sum to exactly 100 with a
  0.001% tolerance).
- Applying a template to a sale materialises concrete installments;
  the plan itself keeps no FK back to the template so subsequent
  template edits never mutate historical plans.
- Operators can add manual installments to an existing plan. If the
  new total exceeds `Sale.finalPrice` the UI shows a hard warning but
  still lets the operator proceed (the total drift is logged for
  audit).
- Due dates resolve based on `DueDateAnchor`:
  - `CONTRACT` — `contractDate + offsetDays`
  - `HANDOVER` — `plannedHandoverDate + offsetDays`
  - `CUSTOM_OFFSET` — `saleCreatedAt + offsetDays`

## Cash-flow & inventory analytics (Faza 8.1 A3–A5)

- **Cash-flow projection** aggregates future `PaymentInstallment`
  amounts by month and subtracts recorded `Payment` rows to project the
  next 12 months of inflow. Rendered as a stacked bar on the dashboard
  and `/izvestaji/uplate`.
- **Time-to-sale (inventory velocity)** counts days between
  `Unit.createdAt` and the first `Sale.contractDate` per unit, then
  averages per project + unit type. Shown on `/izvestaji/zalihe`.
- **Project P&L** = `SUM(Sale.finalPrice WHERE status IN
  ('CONTRACTED','COMPLETED')) − (landCost + constructionCost +
  marketingCost + otherCost)`. Nullable costs are treated as 0 for
  arithmetic but flagged in the UI so an operator knows the P&L is
  incomplete.

## Project clone (Faza 8.2 B4)

- `POST /projects/:id/clone` creates a **structure-only** copy: the
  same `Building` → `Entrance` → `Floor` skeleton plus every `Unit`
  with statuses reset to `PLANNED`. It never carries over sales,
  reservations, payments, commissions, buyers or documents.
- The service runs inside a single transaction. If any step fails the
  whole clone is rolled back — a partial project is worse than none.
- The dialog on `/projekti/[id]` lets the operator pick whether to
  copy prices and floor-plan uploads.

## Agencies

- **Buyer protection**: an agency's registered buyer is protected on
  that project for `protectionDays` days (per-connection value).
  Any other agency's registration during that window returns a fixed,
  identity-hiding Serbian message.
- **Duplicate detection** never discloses which agency claimed the
  buyer.
- Agencies see only projects they've been granted access to via
  `AgencyProjectAccess` rows. Per-unit overrides can hide additional
  units.
- **Network catalog** (first marketplace slice): a project is listed
  to agencies only when `networkCatalogEnabled = true`. The teaser
  DTO has city, price range and availability counts — never unit
  rows, floor plans or internal notes. `Unit.isVisibleToAgencies`
  stays the full-portal flag after a connection.
- **Self-registration** creates an `AGENCY` org on the `partner` plan
  with `verificationStatus = PENDING`. Browsing the catalog is
  allowed; sending `AgencyConnectionRequest` requires `VERIFIED`.
  Investor invite and platform-admin create still mark the agency
  `VERIFIED`. One `PENDING` request per agency–investor pair
  (partial unique index).
- Accepting a request creates or reactivates `AgencyConnection`
  (`ACTIVE`), optionally grants `AgencyProjectAccess` for the
  requested project, and consumes `maxAgencyConnections` on the
  investor plan. The invite-only `AgencyConnection` flow is
  unchanged.
- Commission rules follow the strict precedence chain in
  [`src/server/services/commissions/rules.ts`](../src/server/services/commissions/rules.ts).
- **Referral code** (Faza 8.3 C2): every `AgencyConnection` can
  generate a unique 8-char `referralCode`. The agency share URL is
  `/p/r/<code>` (public catalog, not `/` / sign-in). That path and
  `?ref=<code>` on `/p/[token]` or `/p/projekat/[slug]` set a
  `pd_ref` cookie (30 days). Any reservation request submitted while
  the cookie is set is stamped with `referralCode`, and the resulting
  Reservation and Sale inherit the same code. `/izvestaji/agencije`
  aggregates revenue by referral code so the investor sees the value
  each agency drives even before a formal registration. See
  [`docs/referral.md`](./referral.md).

## Documents

- Uploaded files are streamed to the configured storage provider.
  Logged-in downloads return signed URLs whose lifetime is capped at
  5 minutes (`/api/v1/documents/:id/download` streams locally or
  302-redirects to S3).
- The library at `/dokumenti` lists the latest 50 files for the
  organization. A name or a project, unit, buyer, or category filter
  searches the whole organization, up to 100 rows. A project or unit
  filter also includes files stored on that unit's sales and
  reservations. A buyer filter includes the buyer file and that
  buyer's sales and reservations. Several filters apply together.
  `/dokumenti?dokument={id}` shows that one row.
- `document.manage` can email one active teammate `/d/{token}`.
  The default link stops opening the file after 24 hours. A permanent
  link stays until it is withdrawn. Opening it does not require a
  session. Each open still mints a 5-minute storage URL, with the
  original file name. This is not the public unit offer (`/p/[token]`)
  and not the buyer portal (`/p/kupac/[token]`).
- App delete is a soft-delete (`deletedAt`). The object remains in
  the bucket for 45 days; `POST /api/v1/jobs/purge-deleted-documents`
  then removes it and sets `storagePurgedAt`. A deleted or purged file
  no longer opens from an emailed link.
- MIME allowlist covers PDF, JPEG, PNG, DOCX, XLSX, and the rest of
  `ALLOWED_DOCUMENT_MIME_TYPES`. Max 20 MB.
- An agency download requires `visibility` `AGENCY_SHARED` or
  `BUYER_SHARED` and an active connection to the owning investor.
  KYC files uploaded on the buyer card are `INTERNAL`.
- Sale uploads are two lists on the sale: files of the sale, and
  files of the unit.

## Public microsite (Faza 8.3 C1)

- Investor opts in per project via `publicMicrositeEnabled = true`.
  Route: `/p/projekat/[slug]` where slug is
  `publicMicrositeSlug ?? project.slug`.
- Units on the page are `AVAILABLE`, `ON_HOLD`, `RESERVED`, or
  `DEPOSIT_PAID`, and not archived. There is no separate
  public-catalogue flag. The visitor can filter bedrooms, bathrooms,
  terrace, garden, orientation, area, and price in the browser. See
  [`docs/microsite.md`](./microsite.md).

## Money

- Every column is `Decimal(14, 2)`. Every JS calculation uses
  `decimal.js`. Formatting uses `formatMoney(value, currency)` from
  [`src/lib/formatters/money.ts`](../src/lib/formatters/money.ts).
- Currency default is `EUR`. Historic values preserve their original
  currency; conversions are explicit.

## Notifications

Domain events emit notifications through the service layer. The service
layer never calls React directly. Users see them in the header bell +
`/obavestenja`; email is dispatched via the configured provider (see
[`docs/email.md`](./email.md)).

## Building managers (Faza 11 — `OrganizationType.MANAGER`)

A separate tenant type for professional building managers. Full module
runbook: [`docs/upravnici.md`](./upravnici.md). Rules binding across the
module:

- **Tenant isolation.** Every manager-owned table (`ManagedBuilding`,
  `ManagedUnit`, `BuildingPerson`, `UnitOwnership`, `DuesCharge`,
  `MaintenanceTicket`, `Assembly`, `BuildingNotice`, `ResidentAccess`)
  carries `organizationId`. A manager never sees investor inventory or
  agency connections. The investor module sees only
  `BuildingHandoverRequest` rows it created.
- **Dues generation is idempotent.** `generateDuesForBuilding` and the
  cron `manager-generate-dues` write at most one `DuesCharge` per
  `(unitId, periodYear, periodMonth)` (unique index). Rerunning the job
  skips existing rows — safe to retry after a partial outage.
- **Model-97 reference.** Every `DuesCharge.reference` is derived
  deterministically from the charge `cuid` via `deterministicModel97`
  (`src/lib/payments/model97.ts`). A reprinted uplatnica carries the
  **same** reference the bank already knows.
- **Resident portal is NOT Better Auth.** Residents authenticate with a
  signed cookie `pd_resident = ${accessId}.${hmac}` where `hmac` is
  `HMAC-SHA256(BETTER_AUTH_SECRET, accessId)`. Every request re-reads
  `ResidentAccess` from the DB so revocation is instant. Residents do
  not consume manager org seats.
- **Assembly voting.** One vote per `(agendaItemId, unitId)`. Weight =
  `ManagedUnit.participationShare`. Majorities:
  - `SIMPLE` — more than 50 % of cast votes
  - `ABSOLUTE` — more than 50 % of total weight
  - `TWO_THIRDS` — ≥ ⅔ of total weight
  Vote is upsert (change allowed while voting is open). `closeVoting`
  computes and freezes `AgendaItem.resultSummary`.
- **Maintenance tickets** carry a strict state machine
  (`OPEN → TRIAGED → IN_PROGRESS → AWAITING_PARTS → COMPLETED / CANCELED`).
  Status changes go through `PATCH /manager/tickets/:id`. `COMPLETED`
  with `actualCost` writes a `BuildingExpense` on the chosen `fund`
  (`CURRENT_MAINTENANCE` / `INVESTMENT_FUND` / `OTHER`). The sum per
  fund powers `/izvestaji/upravljanje/troskovi`. The list and board
  open the same ticket in a side panel (`?ticket=`); the full page
  keeps photos, the work log and payouts.
- **Contractors** are `Supplier` rows, not users. The catalog is
  firm-wide. A ticket stores `supplierId`. Closing with a cost copies
  that supplier onto the expense.
- **A resident starts as a person on a unit.** `BuildingPerson` plus
  `UnitOwnership` (`OWNER`, `TENANT` or `USER`) is the register.
  `ResidentAccess` is only the portal invite for one unit and one
  email. **Dodaj stanara** writes all three when an email is present.
- **Shared documents.** `RESIDENT_SHARED` on a building, unit or
  assembly file is visible to a resident of that building. A file on
  a ticket is visible to the person who filed it and to residents of
  that unit even when the file is `INTERNAL`. The building archive
  lists building, unit, ticket and assembly files together.
- **Handover from investor to manager** (`BuildingHandoverRequest`) runs
  as a single transaction. On accept, structure (`Unit` → `ManagedUnit`,
  with `sourceUnitId`) and owners (`Buyer` → `BuildingPerson` +
  `UnitOwnership`) are **copied, not shared**. Only sales in `PAID` /
  `HANDED_OVER` seed ownership.
- **JMBG, `identityNumber`, `taxId` are NEVER copied on handover** (ZZPL
  minimization). The manager receives only the fields they need for
  dues and assemblies: name, email, phone, address. See
  [`docs/obrada-podataka.md`](./obrada-podataka.md).

## Investor ↔ manager hinge

Only one permission crosses the investor/manager boundary:
`project.handover_manager` — allows `INVESTOR_OWNER` / `INVESTOR_ADMIN`
to start a `BuildingHandoverRequest`. It grants **no access** to any
`building.*` / `dues.*` / `ticket.*` / `assembly.*` / `notice.*` /
`resident.*` resource. Managers never gain any investor permission.
