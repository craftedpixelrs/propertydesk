# Enkripcija podataka u PropertyDesk-u

Status: **Nivo 1 — dual-write + envelope + flip reads (PR A–C aktivno)**

Ovaj dokument opisuje kako čuvamo osetljive podatke u bazi i u
object-storage-u. Održavamo ga uz svaku promenu šeme ili biblioteke
ključeva.

**Vezani dokumenti:**
- [`plan-enkripcije.md`](./plan-enkripcije.md) — detaljan plan PR D (drop plaintext), PR E (AWS KMS), PR F (per-tenant KMS + RLS) i prateće mikrofaze (log scrubbing, field RBAC, retention, incident runbook).

## 1. Pretnja i cilj

| Scenario | Šta brani |
| --- | --- |
| Curenje DB dump-a / snapshot-a | Column-level enkripcija (napadač ima samo ciphertext). Puna zaštita tek posle PR D (drop plaintext). |
| Kompromitovani DB kredencijali (read-only) | Column-level + ključ koji **nije** u bazi. |
| Procurenje `.env` fajla | KMS-wrapped ključ (planirano u Nivou 2). |
| Kompromitovan Node proces | Svodi blast radius; KMS + audit log. |
| GDPR Art 32 / ZZPL | Dokumentovane „appropriate technical measures". |
| „Zaboravi me" (GDPR Art 17) | U Nivou 3 — per-tenant KMS ključ → kriptografsko brisanje. |

## 2. Ono što već imamo (van ovog toka)

- **TLS u prenosu** — Supabase, S3, Vercel Edge sve preko HTTPS/TLS.
- **Disk-at-rest** — Supabase Postgres AES-256 default; S3 može SSE-S3 ili SSE-KMS.
- **Hash lozinki** — `better-auth` (argon2id). 2FA modul postoji.
- **AES-256-GCM za billing API ključ** — `src/server/security/secrets.ts`
  (koristi se za SEF/eInvoice API ključ).

## 3. Trenutno stanje — Nivo 1

### 3.1. Primitivi (`src/server/security/`)

| Fajl | Namena |
| --- | --- |
| `field-encryption.ts` | `encryptField` / `decryptField` (AES-256-GCM, format `v1.iv.tag.ct`), `searchHash` (HMAC-SHA256, `fp1.base64url`), `encryptSearchable`, `maskField`, `generateKeys`, `normalizeForSearch`. |
| `envelope.ts` | `envelopeEncrypt` / `envelopeDecrypt` (per-fajl 32B DEK, wrap-ovan master ključem; format `[1B v][12B IV][16B tag][N B data]`), `looksLikeEnvelopeV1`. |
| `pii-dual-write.ts` | Prisma-data patch helperi `buyerPiiPatch`, `bankAccountPiiPatch`, `projectPartyPiiPatch`. Semantika: *value* → upiši sve (`plain`+`Enc`+`Hash`); *null* → obriši sve tri; *undefined* → preskoči. |
| `read-encrypted.ts` | Read-strana: `readBuyerPii`, `readBankAccountPii`, `readProjectPartyPii` sa prefer-ciphertext + fallback-plaintext semantikom; `withBuyerPii` / `withBankAccountPii` / `withProjectPartyPii` kao spread-helperi. |

### 3.2. Pomoćni helper za dokumente (`src/server/documents/`)

| Fajl | Namena |
| --- | --- |
| `body-io.ts` | `shouldEncryptCategory`, `prepareDocumentUploadBody` (pre `storage().put()`), `readDocumentBytes` (jedinstvena ulazna tačka za čitanje), `isEncryptedDocument`. |

Lista osetljivih kategorija (enkriptuju se):
`KYC`, `BUYER`, `SALE`, `RESERVATION`, `PAYMENT`, `AGENCY`,
`COMMISSION`, `INVOICE`, `DUES`, `TICKET`.

Ostale (`PROJECT`, `UNIT`, `BUILDING`, `ASSEMBLY`, `OTHER`) ostaju
plaintext jer se serviraju preko direct-S3 signed URL-a (galerije,
cover slike, javni microsite).

### 3.3. Ključevi (env promenljive)

| Env | Namena | Dev fallback |
| --- | --- | --- |
| `DATA_ENCRYPTION_KEY` | Master AES ključ za polja i DEK-ove. Base64, 32B. | Deterministički iz `BETTER_AUTH_SECRET`. |
| `SEARCH_FINGERPRINT_KEY` | HMAC ključ za fingerprint-e. Base64, 32B. | Deterministički iz `BETTER_AUTH_SECRET`. |

U produkciji su oba obavezna — fali li ijedan, server pukne pri startu
(`src/lib/env.ts` validacija).

Generiši nove ključeve:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Smesti ih u GitHub Actions secrets (već koristimo za `BILLING_SECRET_KEY`):
`DATA_ENCRYPTION_KEY`, `SEARCH_FINGERPRINT_KEY`. Isti ključ **mora** biti
na `my`, `demo` i `staging` dok radimo. (U Nivou 3 se razdvajaju po
okruženju.)

### 3.4. Šema baze (sve nullable, bez migracije podataka)

| Tabela | Nove kolone |
| --- | --- |
| `buyer` | `jmbgEnc`, `jmbgHash`, `identityNumberEnc`, `identityNumberHash`, `taxIdEnc`, `taxIdHash` |
| `billing_bank_account` | `accountNumberEnc`, `ibanEnc`, `ibanHash`, `swiftBicEnc` |
| `project_party` | `taxIdEnc`, `taxIdHash`, `ibanEnc`, `ibanHash` |
| `document` | `encryptedDek` |

Indeksi su na `(organization_id, *Hash)` za O(log n) pretragu po
ciphertext-u (korisno kad budemo flip-ovali equality lookup-e).

### 3.5. Status po fazama

| PR | Šta radi | Status |
| --- | --- | --- |
| **A — Foundation** | Primitivi + šema + ključevi + testovi. Dual-write patch helperi (`pii-dual-write.ts`). | ✅ Deployed |
| **A.2 — Dual-write** | `createBuyer` / `updateBuyer` / `createBankAccount` / `updateBankAccount` / `createProjectParty` / `updateProjectParty` upisuju **plaintext + ciphertext + hash** istom transakcijom. | ✅ Deployed |
| **B — Envelope za fajlove + backfill** | `uploadDocument` enkriptuje osetljive kategorije envelope-om. 6 read ruta (`/d/[token]`, `/api/v1/documents/[id]/download`, `/api/v1/sales/[id]/documents-zip`, sale-portal, share-image, resident-download) prolazi kroz `readDocumentBytes`. Backfill skripta `pnpm db:backfill:encryption`. | ✅ Deployed |
| **C — Flip reads** | Service-layer čitanja (`getBuyerById`, `listBuyers`, `listBankAccounts`, `getDefaultBankAccount`, `listProjectParties`, `contracts.service` PDF, `invoices.service` snapshot, `organization-export.service`) koriste `readBuyerPii` / `readBankAccountPii` / `readProjectPartyPii` — ciphertext je primarni izvor sa plaintext fallback-om. | ✅ Deployed |
| **D — Drop plaintext** | Posle 1–2 nedelje stabilnog dual-write-a, nova migracija briše `jmbg`, `identityNumber`, `taxId`, `accountNumber`, `iban`, `swiftBic` iz šeme. Dump-a baze više ne otkriva PII. | ⏳ Čeka dual-write da sedne |
| **E — AWS KMS integracija (Nivo 2)** | `DATA_ENCRYPTION_KEY` se briše iz env-a. Novi `src/server/security/kms.ts` koristi `@aws-sdk/client-kms` `GenerateDataKey` / `Decrypt`. CloudTrail log svih poziva. | ⏳ Planirano |
| **F — Per-tenant KMS + Postgres RLS (Nivo 3)** | Jedan CMK po organizaciji, kriptografsko brisanje za „zaboravi me", RLS kao druga linija odbrane. | ⏳ Enterprise |

## 4. Kako čitanja rade danas (posle PR C)

**Upis** — svaki `create` / `update` kroz service funkciju:

```ts
// buyers.service.ts
...buyerPiiPatch({ jmbg: input.jmbg, identityNumber: ..., taxId: ... })
```

Rezultat u Postgres-u:

| kolona | vrednost |
| --- | --- |
| `jmbg` | `1234567890123` *(plaintext — biće obrisan u PR D)* |
| `jmbgEnc` | `v1.<iv>.<tag>.<ct>` *(AES-256-GCM)* |
| `jmbgHash` | `fp1.<base64url>` *(deterministički HMAC)* |

**Čitanje** — service funkcija provlači Prisma rezultat kroz
`withBuyerPii` / `readBankAccountPii`:

```ts
// buyers.service.ts
return withBuyerPii(buyer);
// -> buyer.jmbg: decryptField(buyer.jmbgEnc) ?? buyer.jmbg
```

Prioritet: ciphertext → plaintext fallback → null. Idempotent: ponovljeni
poziv daje isti rezultat.

**Pretraga po JMBG/IBAN/PIB** — još uvek plaintext kolona (jer nijedan
API endpoint trenutno ne traži equality lookup po ovim poljima). Kada
budemo uvodili, pretraga ide kroz `jmbgHash = searchHash(input)` —
indeks `buyer_org_jmbg_hash_idx` je spreman.

## 5. Backfill (`prisma/scripts/encrypt-pii-backfill.ts`)

Idempotent skripta koja popunjava `*Enc` + `*Hash` za postojeće zapise
koji imaju plaintext ali `Enc = NULL`. Pokreće se lokalno:

```bash
# Dry-run (preporučeno prvo)
pnpm db:backfill:encryption -- --dry-run

# Pravi upis, batch 100 redova
pnpm db:backfill:encryption

# Samo jedna tabela
pnpm db:backfill:encryption -- --only=buyers --batch-size=250
```

Skripta koristi `DATABASE_URL` iz env-a. Za produkciju:

```powershell
$env:DATABASE_URL = (Get-Content .env.production.local | Select-String "^DATABASE_URL=").ToString().Substring(13)
$env:DATA_ENCRYPTION_KEY = "<prod-key>"
$env:SEARCH_FINGERPRINT_KEY = "<prod-key>"
pnpm db:backfill:encryption -- --dry-run
```

**Napomena**: `src/` nije prisutan u produkcijskom Docker image-u
(samo kompajlovan `.next/standalone`), pa skripta ne može da se pokrene
iz kontejnera. Primitivi su inline-ovani u samoj skripti (`prisma/scripts/encrypt-pii-backfill.ts`), bez
`server-only` guarda.

## 6. Rotacija ključeva (`v1 → v2`)

Format `v1.iv.tag.ct` dozvoljava uvođenje `v2` bez rušenja postojećih
zapisa. Procedura:

1. Generiši novi ključ, postavi ga u env kao `DATA_ENCRYPTION_KEY_V2`.
2. Objavi novu verziju aplikacije — `encryptField` piše kao `v2.*`,
   `decryptField` pokušava `v2` pa `v1`.
3. Pozadinski job re-enkriptuje postojeće `v1` zapise u `v2` (čita,
   dešifruje starim, enkriptuje novim, piše).
4. Kada je svih 100 % migrirano, ukloni stari ključ iz env-a.

Za fingerprint ključ rotacija je skuplja — svaki hash se mora ponovo
izračunati jer je deterministički. To radimo samo u incident-response
scenariju (potvrđeno curenje `SEARCH_FINGERPRINT_KEY`-a).

## 7. Operacija

- **Donošenje / vraćanje ključa u produkciji**: `GitHub → Settings →
  Secrets → Actions → DATA_ENCRYPTION_KEY`. Isti postupak za
  `SEARCH_FINGERPRINT_KEY`. Dodatno: `/opt/propertydesk/.env`,
  `.env.demo`, `.env.staging` na VPS-u 159.89.104.12. Posle promene —
  rebuild/restart kontejnera.
- **Nikad** ne komituj ključ. Nikad ne loguj ciphertext u clear — logger
  filter maze polja koja počinju sa `v1.` (vidi `src/lib/logger.ts`).
- **Backup baze sadrži ciphertext**. Backup servera **ne sme** sadržati
  env fajlove sa ključevima — i ne sadrži ih (verifikovano u
  `backup-verify.service.ts`).
- Za potpuni DR: potrebni su *i* DB backup *i* trenutni ključevi u env-u.
  Čim pređemo na KMS (Nivo 2), DR se radi preko KMS cross-region
  replication-a.
- **Dump baze danas** (pre PR D) i dalje otkriva PII jer plaintext kolone
  i dalje postoje. PR D je taj koji konačno daje garanciju
  „dump bez ključa = beskorisno".

## 8. Verifikacija stanja

```sql
-- Postoje li enkripcione kolone?
SELECT column_name FROM information_schema.columns
WHERE table_name IN ('buyer','billing_bank_account','project_party','document')
  AND column_name LIKE '%Enc' OR column_name LIKE '%Hash' OR column_name = 'encryptedDek'
ORDER BY table_name, column_name;

-- Da li novi upis stvara ciphertext?
SELECT id, jmbg,
       LEFT("jmbgEnc", 20) || '...' AS jmbgEnc_start,
       LEFT("jmbgHash", 20) || '...' AS jmbgHash_start
FROM buyer
ORDER BY "updatedAt" DESC
LIMIT 5;
```

## 9. Testovi

| Fajl | Pokrivenost |
| --- | --- |
| `src/server/security/field-encryption.test.ts` | 17 testova: round-trip, tamper detection, unicode, keys generation, format kompatibilnost `v1.*`. |
| `src/server/security/envelope.test.ts` | 13 testova: round-trip, large payload (1 MB), tamper, version mismatch, wrong DEK. |
| `src/server/security/pii-dual-write.test.ts` | 10 testova: value/null/undefined semantika za svaki model. |
| `src/server/security/read-encrypted.test.ts` | 10 testova: ciphertext > plaintext prioritet, legacy fallback, idempotentnost. |
| `src/server/documents/body-io.test.ts` | 5 testova: kategorijska politika, upload preparation, plaintextSize pass-through. |

**55 testova** pokriva ceo enkripcioni sloj. Pokreće se kroz
`pnpm test` ili ciljano `node ./node_modules/vitest/vitest.mjs run src/server/security`.
