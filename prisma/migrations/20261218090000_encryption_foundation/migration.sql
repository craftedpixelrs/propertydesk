-- Enkripcija osetljivih polja i fajlova (foundation).
--
-- Dodajemo samo NULLABLE kolone kako postojeci redovi ostaju netaknuti
-- i aplikacija pre ovog PR-a nastavlja da radi bez izmena. Sledeci PR
-- (encryption-rollout) ukljucuje dual-write servisima i backfill.
--
-- Konvencija kolona u ovoj sablonu je camelCase (bez snake_case
-- mapiranja); drzimo se istog stila kao u ostatku seme.
--
--   <field>Enc   = AES-256-GCM ciphertext (format `v1.iv.tag.ct`).
--   <field>Hash  = HMAC-SHA256 fingerprint (`fp1.base64url`) za pretragu.
--
-- Za fajlove:
--   document.encryptedDek = wrap-ovan DEK (`v1.iv.tag.ct`).
--     Ciphertext tela fajla ide u storage (S3 / local), DEK u DB.

-- -------------------- Buyer --------------------
ALTER TABLE "buyer"
  ADD COLUMN "jmbgEnc" TEXT,
  ADD COLUMN "jmbgHash" TEXT,
  ADD COLUMN "identityNumberEnc" TEXT,
  ADD COLUMN "identityNumberHash" TEXT,
  ADD COLUMN "taxIdEnc" TEXT,
  ADD COLUMN "taxIdHash" TEXT;

CREATE INDEX "buyer_org_jmbg_hash_idx" ON "buyer" ("organizationId", "jmbgHash");
CREATE INDEX "buyer_org_identity_number_hash_idx" ON "buyer" ("organizationId", "identityNumberHash");
CREATE INDEX "buyer_org_tax_id_hash_idx" ON "buyer" ("organizationId", "taxIdHash");

-- -------------------- BillingBankAccount --------------------
ALTER TABLE "billing_bank_account"
  ADD COLUMN "accountNumberEnc" TEXT,
  ADD COLUMN "ibanEnc" TEXT,
  ADD COLUMN "ibanHash" TEXT,
  ADD COLUMN "swiftBicEnc" TEXT;

CREATE INDEX "billing_bank_account_iban_hash_idx" ON "billing_bank_account" ("ibanHash");

-- -------------------- ProjectParty --------------------
ALTER TABLE "project_party"
  ADD COLUMN "taxIdEnc" TEXT,
  ADD COLUMN "taxIdHash" TEXT,
  ADD COLUMN "ibanEnc" TEXT,
  ADD COLUMN "ibanHash" TEXT;

CREATE INDEX "project_party_org_tax_id_hash_idx" ON "project_party" ("organizationId", "taxIdHash");

-- -------------------- Document (envelope za fajlove) --------------------
ALTER TABLE "document"
  ADD COLUMN "encryptedDek" TEXT;
