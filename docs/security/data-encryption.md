# Enkripcija podataka u PropertyDesk-u

Status: **Nivo 1 — foundation (PR #1)**

Ovaj dokument opisuje kako čuvamo osetljive podatke u bazi i u
object-storage-u. Održavamo ga uz svaku promenu šeme ili biblioteke
ključeva.

## 1. Pretnja i cilj

| Scenario | Šta brani |
| --- | --- |
| Curenje DB dump-a / snapshot-a | Column-level enkripcija (napadač ima samo ciphertext). |
| Kompromitovani DB kredencijali (read-only) | Column-level + ključ koji **nije** u bazi. |
| Procurenje `.env` fajla | KMS-wrapped ključ (planirano u Nivou 2). |
| Kompromitovan Node proces | Svodi blast radius; KMS + audit log. |
| GDPR Art 32 / ZZPL | Dokumentovane „appropriate technical measures". |
| „Zaboravi me" (GDPR Art 17) | U Nivou 3 — per-tenant KMS ključ → kriptografsko brisanje. |

## 2. Ono što već imamo (van ovog PR-a)

- **TLS u prenosu** — Supabase, S3, Vercel Edge sve preko HTTPS/TLS.
- **Disk-at-rest** — Supabase Postgres AES-256 default; S3 može SSE-S3 ili SSE-KMS.
- **Hash lozinki** — `better-auth` (argon2id). 2FA modul postoji.
- **AES-256-GCM za billing API ključ** — `src/server/security/secrets.ts`
  (koristi se za SEF/eInvoice API ključ).

## 3. Novo u ovom PR-u (foundation)

### 3.1. Primitivi

- **`src/server/security/field-encryption.ts`**
  - `encryptField(plain)` / `decryptField(ct)` — AES-256-GCM, format `v1.iv.tag.ct`.
  - `searchHash(value)` — HMAC-SHA256 fingerprint za egzaktnu pretragu
    bez otkrivanja plaintext-a. Normalizuje whitespace + case.
  - `encryptSearchable(value)` — jednim pozivom vrati `{ ciphertext, fingerprint }`.
  - `maskField(ct)` — maskirani pregled za admin UI.
  - `generateKeys()` — izlistaj dve nove 32B base64 vrednosti.

- **`src/server/security/envelope.ts`**
  - `envelopeEncrypt(body)` — generiše per-file 32B DEK, enkriptuje telo
    AES-256-GCM-om, vrati `{ ciphertext, encryptedDek, plaintextSize }`.
    `ciphertext` ide u S3 / local storage; `encryptedDek` u DB kolonu.
  - `envelopeDecrypt(ciphertext, encryptedDek)` — obrnuto.
  - `looksLikeEnvelopeV1(buffer)` — detektuj da li je blob već u novom
    formatu (korisno pri migraciji legacy fajlova).

### 3.2. Ključevi (env promenljive)

| Env | Namena | Dev fallback |
| --- | --- | --- |
| `DATA_ENCRYPTION_KEY` | Master AES ključ za polja i DEK-ove. Base64, 32B. | Deterministički iz `BETTER_AUTH_SECRET`. |
| `SEARCH_FINGERPRINT_KEY` | HMAC ključ za fingerprint-e. Base64, 32B. | Deterministički iz `BETTER_AUTH_SECRET`. |

U produkciji su oba obavezna — fali li ijedan, server pukne pri startu.

Generiši nove ključeve:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Smesti ih u GitHub Actions secrets (već koristimo za `BILLING_SECRET_KEY`):
`DATA_ENCRYPTION_KEY`, `SEARCH_FINGERPRINT_KEY`. Isti ključ **mora** biti
na `my`, `demo` i `staging` dok radimo. (U Nivou 3 se razdvajaju po
okruženju.)

### 3.3. Šema baze (sve nullable, bez migracije podataka)

| Tabela | Nove kolone |
| --- | --- |
| `buyer` | `jmbg_enc`, `jmbg_hash`, `identity_number_enc`, `identity_number_hash`, `tax_id_enc`, `tax_id_hash` |
| `billing_bank_account` | `account_number_enc`, `iban_enc`, `iban_hash`, `swift_bic_enc` |
| `project_party` | `tax_id_enc`, `tax_id_hash`, `iban_enc`, `iban_hash` |
| `document` | `encrypted_dek` |

Indeksi su na `(organization_id, *_hash)` za O(log n) pretragu po ciphertext-u.

### 3.4. Šta ovaj PR **ne** menja

- Nijedan servis još uvek ne upisuje ciphertext — plaintext kolone i dalje
  nose stvarnu vrednost. Ovaj PR je **isključivo foundation**: primitive +
  mesto u šemi + ključevi + testovi. Nula rizika za postojeće tokove.
- Nema backfill skripte još uvek (sledeći PR).
- Signed URL-ovi za dokumente rade isto kao i do sada (fajlovi nisu
  envelope-enkriptovani dok se ne ubaci wiring).

## 4. Planirani sledeći koraci

### PR 2 — dual-write servisi (~2 dana)

- U `buyers.service.ts`, `billing-bank-account.service.ts`,
  `project-parties.service.ts`: upis plaintext-a prati paralelan upis
  ciphertext-a + fingerprint-a. Čitanja i dalje iz plaintext-a.
- U `documents.service.ts`: nova funkcija `uploadEncryptedDocument()`
  primenjuje envelope. Lista „encrypted categories" (KYC, BUYER, SALE,
  RESERVATION, PAYMENT, AGENCY, COMMISSION, INVOICE, DUES, TICKET)
  automatski ide kroz envelope. PROJECT/UNIT/BUILDING/ASSEMBLY (public
  cover slike, logo) ostaju kao do sada.
- Backfill skripta `prisma/scripts/encrypt-pii-backfill.ts` — ide u batch-ovima
  od 100 redova, idempotentna, loguje napredak. Pokreće se ručno iz CLI
  (`pnpm backfill:encryption`).

### PR 3 — flip reads (~1 dan)

- Pročitaj ciphertext kolonu; fallback na plaintext ako je null.
- Pretrage po JMBG/IBAN-u u API-jima prelaze na fingerprint hash.

### PR 4 — drop plaintext (~0.5 dan)

- Posle 1–2 nedelje dual-write-a i verifikacije, nova migracija briše
  plaintext kolone. Napadač koji u tom trenutku napravi dump-a dobija
  samo ciphertext.

### PR 5 — AWS KMS integracija (Nivo 2) (~1 nedelja)

- `DATA_ENCRYPTION_KEY` se briše iz env-a. Umesto njega:
  - Novi modul `src/server/security/kms.ts` zove AWS KMS
    `GenerateDataKey` / `Decrypt` preko `@aws-sdk/client-kms`.
  - Upis: KMS vraća par (plaintext DEK, encrypted DEK). Koristimo
    plaintext DEK u memoriji par ms, encrypted DEK ide u DB.
  - Čitanje: encrypted DEK → KMS `Decrypt` → plaintext DEK → GCM
    decrypt → odbaci plaintext DEK.
  - CloudTrail logovanje svakog KMS poziva — forenzika + alarmi na
    neobične stope dekripcija.
- Format ciphertext-a ostaje `v1.*` jer je struktura ista; menja se
  samo "ko wrap-uje DEK" (lokalni ključ → KMS CMK). Postojeći blobovi
  se mogu re-wrapovati u pozadinskom jobu.

### PR 6+ — per-tenant KMS ključ + Postgres RLS (Nivo 3)

- Jedan KMS CMK po organizaciji (ili projektu kod enterprise ugovora).
- „Zaboravi me" = `aws kms schedule-key-deletion` → za 7 dana svi
  klijentovi podaci postaju nepovratna buka. GDPR Art 17 kompletan.
- Postgres RLS policy `USING (organization_id = current_setting('app.org_id')::uuid)`
  na svim tabelama sa `organizationId` — dodatna linija odbrane.
- mTLS između Node-a i Supabase baze.

## 5. Rotacija ključeva (`v1 → v2`)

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

## 6. Operacija

- Kako doneti/vratiti ključ u produkciji: `GitHub → Settings → Secrets
  → Actions → DATA_ENCRYPTION_KEY`. Isti postupak za `SEARCH_FINGERPRINT_KEY`.
- **Nikad** ne komituj ključ. Nikad ne loguj ciphertext u clear (logger
  ima filter koji mazu polja koja počinju sa `v1.`).
- Backup baze **sadrži ciphertext**. Backup servera **ne sme** sadržati
  env fajlove sa ključevima — i ne sadrži ih (verifikovano u
  `backup-verify.service.ts`).
- Za potpuni DR: potrebni su *i* DB backup *i* trenutni ključevi u env-u.
  Čim pređemo na KMS (Nivo 2), DR se radi preko KMS cross-region
  replication-a.
