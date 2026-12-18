-- Enkripcija osetljivih polja i fajlova (foundation).
--
-- Dodajemo samo NULLABLE kolone kako postojeci redovi ostaju netaknuti
-- i aplikacija pre ovog PR-a nastavlja da radi bez izmena. Sledeci PR
-- (encryption-rollout) ukljucuje dual-write servisima i backfill.
--
-- Konvencija kolona:
--   <field>_enc   = AES-256-GCM ciphertext (format `v1.iv.tag.ct`).
--   <field>_hash  = HMAC-SHA256 fingerprint (`fp1.base64url`) za pretragu.
--
-- Za fajlove:
--   document.encrypted_dek = wrap-ovan DEK (`v1.iv.tag.ct`).
--     Ciphertext tela fajla ide u storage (S3 / local), DEK u DB.

-- -------------------- Buyer --------------------
ALTER TABLE "buyer"
  ADD COLUMN "jmbg_enc" TEXT,
  ADD COLUMN "jmbg_hash" TEXT,
  ADD COLUMN "identity_number_enc" TEXT,
  ADD COLUMN "identity_number_hash" TEXT,
  ADD COLUMN "tax_id_enc" TEXT,
  ADD COLUMN "tax_id_hash" TEXT;

CREATE INDEX "buyer_org_jmbg_hash_idx" ON "buyer" ("organization_id", "jmbg_hash");
CREATE INDEX "buyer_org_identity_number_hash_idx" ON "buyer" ("organization_id", "identity_number_hash");
CREATE INDEX "buyer_org_tax_id_hash_idx" ON "buyer" ("organization_id", "tax_id_hash");

-- -------------------- BillingBankAccount --------------------
ALTER TABLE "billing_bank_account"
  ADD COLUMN "account_number_enc" TEXT,
  ADD COLUMN "iban_enc" TEXT,
  ADD COLUMN "iban_hash" TEXT,
  ADD COLUMN "swift_bic_enc" TEXT;

CREATE INDEX "billing_bank_account_iban_hash_idx" ON "billing_bank_account" ("iban_hash");

-- -------------------- ProjectParty --------------------
ALTER TABLE "project_party"
  ADD COLUMN "tax_id_enc" TEXT,
  ADD COLUMN "tax_id_hash" TEXT,
  ADD COLUMN "iban_enc" TEXT,
  ADD COLUMN "iban_hash" TEXT;

CREATE INDEX "project_party_org_tax_id_hash_idx" ON "project_party" ("organization_id", "tax_id_hash");

-- -------------------- Document (envelope za fajlove) --------------------
ALTER TABLE "document"
  ADD COLUMN "encrypted_dek" TEXT;
