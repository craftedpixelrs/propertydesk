# Billing security posture

## Secrets i enkripcija osetljivih polja

Billing deli opšti okvir enkripcije sa ostatkom aplikacije (Nivo 1),
ali ima **odvojen master ključ** (`BILLING_SECRET_KEY`) namenski za
SEF/eInvoice API ključ — to je namerno jer billing ima drugi rotacioni
životni ciklus.

Enkriptovana polja:

1. **SEF API key** — `CompanyBillingProfile.sefApiKeyEncrypted`.
   AES-256-GCM kroz [`secrets.ts`](../../src/server/security/secrets.ts),
   ključ `BILLING_SECRET_KEY`.
2. **Bank račun podaci** — `BillingBankAccount.accountNumberEnc`,
   `ibanEnc`/`ibanHash`, `swiftBicEnc`. Ovo je deo **Nivo 1
   column-level** enkripcije (od PR A/C), koristi
   [`field-encryption.ts`](../../src/server/security/field-encryption.ts)
   sa ključem `DATA_ENCRYPTION_KEY`. Detalji:
   [`docs/security/data-encryption.md`](../security/data-encryption.md).

Oba kanala koriste AES-256-GCM:

- 32-byte ključ iz env promenljive (obavezno u produkciji; boot pada bez nje).
- Fresh 12-byte IV per record.
- 16-byte GCM auth tag.
- Concatenated as `iv | tag | ciphertext`, then base64.

Rotacija SEF ključa:
1. Set both `BILLING_SECRET_KEY_PREVIOUS` and a new `BILLING_SECRET_KEY`.
2. Run `scripts/rotate-billing-secrets.ts` (todo — reads all encrypted
   fields, decrypts with previous key, re-encrypts with new one).
3. Remove the previous key.

Rotacija `DATA_ENCRYPTION_KEY` (koji prekriva bank račune i PII kupaca):
videti [glavni dokument](../security/data-encryption.md#6-rotacija-kljuceva-v1--v2).

## RBAC

Billing gates use the `billing.*` permission tree. See
[../permissions.md](../permissions.md) for the full matrix.

Enforcement points:

- Every server action in `naplata/**` calls `requireSuperAdmin()` or
  `requirePermission('billing.<action>')`.
- Every route in `/api/v1/billing/**` calls the same primitive.
- Tenant-facing pages (`podesavanja/pretplata`, `podesavanja/fakture`)
  enforce that the resource's `organizationId` equals the caller's
  active organization.

## Restricted-mode enforcement

Middleware short-circuits requests from users whose active org is in
`RESTRICTED` unless the permission is in
`resolved.restrictedModeAllowedPermissions`. The list defaults to a
read-only allowlist (see [settings.md](./settings.md)). This is enforced
in `src/server/permissions/require.ts` — every service call passes
through it.

## Audit

Every mutation writes an `AuditLog` row via
[`recordAudit`](../../src/server/audit/audit.ts). Billing extends the
`AuditAction` union with 20+ dedicated actions (see the source for the
full list). We deliberately do not truncate `previousValues` /
`newValues` for billing rows — the trail is a legal requirement.

## PII

- Invoice PDFs contain payer name and reference. They're served through
  a signed, short-lived route protected by RBAC — never stored in
  publicly-readable cloud storage. Kategorija `INVOICE` je u listi
  envelope-enkriptovanih (PR B), tako da sam PDF u S3 je ciphertext.
- Bank statement imports may include third-party personal names (payer
  side). Retention is 7 years (Serbian bookkeeping law); everything is
  deleted when the parent `BankStatementImport` row is purged.

## Idempotent side effects

All mutating routes are idempotent by construction:

- Payment recording uses a client-supplied `externalReference` (unique)
  or hashes `(invoiceId, amount, paidAt, reference)`.
- Bank statement lines hash to `(importId, bookingDate, amount, reference)`.
- Invoice generation is bounded by
  `invoice_subscription_period_automatic_unique`.

This eliminates the "user clicked twice" and "cron ran twice" bug
categories.
