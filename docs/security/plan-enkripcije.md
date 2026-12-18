# Plan dalje enkripcije — PR D i dalje

**Dokument-roadmap**: šta sledi posle završene faze PR A–C, zašto, kada i kako.

Referenca na trenutno stanje: [`docs/security/data-encryption.md`](./data-encryption.md).

> Taj dokument opisuje **trenutno aktivan sistem** (Nivo 1 dual-write + envelope + flip reads).
> Ovaj dokument opisuje **šta ostaje da bi enkripcija bila stvarno "jaka"** — korak po korak, sa SQL-om, rizicima, i jasnim kriterijumima "spremno je".

---

## Stanje na dan **18. decembar 2026**

| | Status |
|---|---|
| **PR A** — primitive (`field-encryption.ts`, `envelope.ts`), šema sa `*Enc`/`*Hash`/`encryptedDek`, ključevi (`DATA_ENCRYPTION_KEY`, `SEARCH_FINGERPRINT_KEY`) u GitHub Actions + VPS `.env` | ✅ Deployed |
| **PR A.2** — dual-write (`buyerPiiPatch`, `bankAccountPiiPatch`, `projectPartyPiiPatch`) u `create`/`update` servisima | ✅ Deployed |
| **PR B** — envelope enkripcija za osetljive kategorije dokumenata + 6 download ruta kroz `readDocumentBytes` + backfill skripta | ✅ Deployed |
| **PR C** — flip reads (`readBuyerPii`, `readBankAccountPii`, `readProjectPartyPii`) sa plaintext fallback-om | ✅ Deployed |
| **PR D** — drop plaintext kolone | ⏳ Ovaj dokument |
| **PR E** — AWS KMS integracija (Nivo 2) | ⏳ Ovaj dokument |
| **PR F** — per-tenant KMS + Postgres RLS (Nivo 3) | ⏳ Ovaj dokument |
| **Mikrofaze** (log scrubbing, field-level RBAC, rotacioni runbook, KYC retention…) | ⏳ Ovaj dokument |

**Garancija koja već važi:** novi upis bilo kog kupca / bank naloga / projektne strane i bilo kog KYC/SALE/INVOICE fajla ostavlja ciphertext u bazi/S3. Čitanja preferiraju ciphertext.

**Garancija koja još ne važi:** DB dump i dalje otkriva PII jer plaintext kolone postoje. To rešava PR D.

---

## PR D — Drop plaintext kolone

### Cilj

Potpuno ukloniti plaintext PII kolone iz baze. Posle ovog PR-a, DB dump bez `DATA_ENCRYPTION_KEY`-a je kriptografski beskoristan za sledeća polja:

- `buyer.jmbg`, `buyer.identityNumber`, `buyer.taxId`
- `billing_bank_account.accountNumber`, `billing_bank_account.iban`, `billing_bank_account.swiftBic`
- `project_party.taxId`, `project_party.iban`

### Kada

Kriterijumi za start PR-a D (svi moraju biti `true`):

1. **Minimum 14 dana** stabilnog dual-write-a od `c1d75b9` (deploy od 18. dec 2026). → **najranije 1. januar 2027**.
2. **Nula grešaka** u produkcijskim logovima koje potiču iz `decryptField` / `envelopeDecrypt` u poslednjih 7 dana.
3. **Backfill završen**: `pnpm db:backfill:encryption --dry-run` prijavljuje `would-update=0` na sve tri baze (aws‑0 i aws‑1).
4. **Verifikacija 100% popunjenosti** — SQL (vidi dole) vraća 0 redova za svaku tabelu.

### Pre-flight verifikacija (SQL)

```sql
-- 1) Buyer — svi redovi sa plaintext-om moraju imati i Enc
SELECT COUNT(*) AS problematic
FROM buyer
WHERE "organizationId" IS NOT NULL
  AND (
    (jmbg IS NOT NULL AND "jmbgEnc" IS NULL)
    OR ("identityNumber" IS NOT NULL AND "identityNumberEnc" IS NULL)
    OR ("taxId" IS NOT NULL AND "taxIdEnc" IS NULL)
  );
-- Očekivano: 0

-- 2) BillingBankAccount
SELECT COUNT(*) AS problematic
FROM billing_bank_account
WHERE
  ("accountNumber" IS NOT NULL AND "accountNumberEnc" IS NULL)
  OR (iban IS NOT NULL AND "ibanEnc" IS NULL)
  OR ("swiftBic" IS NOT NULL AND "swiftBicEnc" IS NULL);
-- Očekivano: 0

-- 3) ProjectParty
SELECT COUNT(*) AS problematic
FROM project_party
WHERE
  ("taxId" IS NOT NULL AND "taxIdEnc" IS NULL)
  OR (iban IS NOT NULL AND "ibanEnc" IS NULL);
-- Očekivano: 0
```

Pokrenuti **i na prod (aws‑1) i na demo/staging (aws‑0)**. Ako ima problematic > 0: pokreni `pnpm db:backfill:encryption` i ponovi.

### Šta tačno PR D menja

#### Kod

1. **`prisma/schema.prisma`** — ukloniti plaintext kolone:
    ```diff
     model Buyer {
       id String @id @default(cuid())
       ...
    -  jmbg           String?
       jmbgEnc        String?
       jmbgHash       String?
    -  identityNumber String?
       identityNumberEnc  String?
       identityNumberHash String?
    -  taxId          String?
       taxIdEnc       String?
       taxIdHash      String?
       ...
     }
    ```
   Analogno za `BillingBankAccount` (bez plaintext `accountNumber`, `iban`, `swiftBic`) i `ProjectParty` (bez plaintext `taxId`, `iban`).

2. **`src/server/security/read-encrypted.ts`** — pojednostavniti: fallback na plaintext nestaje.
    ```diff
    -function prefer(enc, plain) {
    -  if (enc) { const d = decryptField(enc); if (d != null) return d; }
    -  return plain ?? null;
    -}
    +function prefer(enc) {
    +  return enc ? decryptField(enc) : null;
    +}
    ```
   `readBuyerPii`, `readBankAccountPii`, `readProjectPartyPii` ostaju API-kompatibilni.

3. **`src/server/security/pii-dual-write.ts`** — ukloniti plaintext kolone iz patch output-a.
    ```diff
     function paired(key, encKey, hashKey, value) {
       if (value === undefined) return {};
       if (value === null || value === "") {
    -    const out = { [key]: null, [encKey]: null };
    +    const out = { [encKey]: null };
         if (hashKey) out[hashKey] = null;
         return out;
       }
    -  const out = { [key]: value, [encKey]: encryptField(value), ... };
    +  const out = { [encKey]: encryptField(value), ... };
     }
    ```
   Posledica: ne piše se u ne-postojeće plaintext kolone. Prisma će se bez toga žaliti.

4. **`src/server/services/buyers.service.ts`** — ukloniti plaintext iz Prisma `data`:
    ```diff
     const data = {
    -  firstName: ...,
    -  jmbg: input.jmbg,  // <- ovo nestaje
    -  ...buyerPiiPatch({ jmbg: input.jmbg, ... }),
    +  firstName: ...,
    +  ...buyerPiiPatch({ jmbg: input.jmbg, ... }),
     };
    ```
   Već je fino — `buyerPiiPatch` je bio "spread na vrhu", pa plaintext kolonu nije tretirao direktno.

5. **`src/server/services/billing/invoices/service.ts`** — fallback `?? account.accountNumber` više ne postoji (kolona ne postoji):
    ```diff
    -accountNumber: pii.accountNumber ?? account.accountNumber,
    +accountNumber: pii.accountNumber!,  // non-null jer je upisano u dual-write period
    ```
   (Ako je `pii.accountNumber` ipak `null` zbog neke greške, invoice generacija pada. To je tačno ono što želimo — bolje nego da upišemo prazan bankovni nalog.)

6. **`prisma/scripts/encrypt-pii-backfill.ts`** — više nema smisla (nema šta da backfill-uje). Ostaviti fajl sa `// DEPRECATED: nema plaintext kolona za backfill` kao istorijski trag, ili obrisati potpuno. Preporuka: **obrisati** (git history je dovoljan).

7. **`src/server/services/organization-export.service.ts`** — jednostavniji select bez plaintext kolona.

#### Migracija

```sql
-- prisma/migrations/20270102000000_drop_plaintext_pii/migration.sql

BEGIN;

-- Buyer
ALTER TABLE buyer DROP COLUMN IF EXISTS jmbg;
ALTER TABLE buyer DROP COLUMN IF EXISTS "identityNumber";
ALTER TABLE buyer DROP COLUMN IF EXISTS "taxId";

-- BillingBankAccount
ALTER TABLE billing_bank_account DROP COLUMN IF EXISTS "accountNumber";
ALTER TABLE billing_bank_account DROP COLUMN IF EXISTS iban;
ALTER TABLE billing_bank_account DROP COLUMN IF EXISTS "swiftBic";

-- ProjectParty
ALTER TABLE project_party DROP COLUMN IF EXISTS "taxId";
ALTER TABLE project_party DROP COLUMN IF EXISTS iban;

COMMIT;
```

#### Dokumentacija i testovi

- `docs/security/data-encryption.md` — status tabela, SQL verifikacija, "šta brani" sekcija.
- `docs/kyc.md` — izbaciti spominjanje `jmbg`/`identityNumber` kao "polja", jer su to samo imena kroz koja app pristupa dekriptovanom view-u.
- Unit testovi za `read-encrypted.ts` — ukloniti test "falls back to plaintext when ciphertext is null (legacy row)" (više nije dostupno); ali *dodati* test "returns null when ciphertext is missing".
- E2E test: pokreni `pnpm vitest run` nakon migracije — mora da prođe.

### Rizici i mitigacija

| Rizik | Verovatnoća | Mitigacija |
|---|---|---|
| Postoji legacy red bez `*Enc` koji nije uhvaćen SQL pre-flight-om | Nisko | Pre-flight je `COUNT(*) WHERE plain IS NOT NULL AND enc IS NULL` — pokriva sve slučajeve. Backfill je tu ako treba. |
| App code na neželjenom mestu čita `buyer.jmbg` direktno (misleći da je kolona) | Srednje | TSC error posle schema promene je očigledan — Prisma uklanja polje iz TS tipa `Buyer`. Grep za `.jmbg` pre PR-a. |
| Rollback — ako posle migracije nešto pukne | Nisko | Migracija je destruktivna; rollback traži vraćanje kolone i backfill plaintext-a iz ciphertext-a. Preporuka: **napravi DB snapshot pre nego što se pokrene migracija.** |
| Backup-i pre PR-a D još uvek sadrže plaintext | Visoko | Normalno; backup retention je 30 dana. Nakon 30 dana, ni jedan backup nema plaintext. Dok traje period, backup fajlovi su već AES-256 na disku Supabase-a. |

### Rollout plan

1. **Dan −2**: pokreni pre-flight SQL na prod i demo/staging. Rezultat: `problematic = 0` na obe.
2. **Dan −1**: Supabase Dashboard → backup snapshot prod baze (prikladan trenutak zaokruži).
3. **Dan 0, prvi commit** (sa `[skip-prod-app]` ili bez — svejedno):
   - Code (sve izmene iznad).
   - Migracija.
   - Prvi commit samo migrira (sa `[skip-prod-app]` da ne redeploy-uje prod app odmah). Čeka se da potvrdimo da migracija ne grešiti.
4. **Dan 0, drugi commit** (bez `[skip-prod-app]`): redeploy prod app sa novim code-om koji više ne čita plaintext.
5. **Dan 0+1 h**: health check, smoke test (napravi test kupca, zatvori, otvori — vidi da JMBG radi).

### Posledica

- Svaki `SELECT * FROM buyer` u Supabase Studio-u vidi `v1....` u `jmbgEnc` koloni. Ništa drugo.
- `pg_dump` output je kriptografski šum za PII polja.
- Kompromitovani read-only DB kredencijali (recimo, curenje connection string-a) **ne otkrivaju PII**.
- Zaposleni sa `SELECT` pristupom bazi **ne vidi JMBG** — mora da ide kroz aplikaciju koja ima ključ.

---

## PR E — AWS KMS (Nivo 2)

### Cilj

Premestiti master ključ (`DATA_ENCRYPTION_KEY`) iz env fajla u AWS KMS. Posle ovog PR-a:
- Env fajl ne sadrži nikakav master ključ.
- Svaki `encryptField` / `decryptField` interno zove AWS KMS `GenerateDataKey` / `Decrypt`.
- CloudTrail loguje svaki poziv — forenzika + alarmi na neobične stope.
- Rotacija ključa postaje zero-downtime AWS operacija.

### Kada

Kriterijumi za start:

1. PR D završen i stabilan **minimum 7 dana**.
2. Klijent ili ugovor koji traži KMS attestaciju postoji (enterprise segment).
3. Mesečna cena KMS-a opravdana (procena: ~$5 za 100k poziva/mes.).

### Arhitektura

**Trenutno (Nivo 1):**
```
Node proces → DATA_ENCRYPTION_KEY (iz env-a) → AES-256-GCM → DB
```

**Posle PR-a E (Nivo 2):**
```
Node proces (ima IAM role) → AWS KMS "pd-master-cmk" →
    GenerateDataKey vraća (plaintextDek, encryptedDek)
    plaintextDek: AES-256 ključ u memoriji par ms
    encryptedDek: wrap-ovan KMS CMK-om, čuva se uz podatak

Upis: GenerateDataKey → AES-256-GCM(plaintextDek, body) → upiši encryptedDek + ciphertext u DB
Čitanje: pročitaj encryptedDek → KMS Decrypt → AES-256-GCM(plaintextDek, ciphertext) → odbaci plaintextDek
```

### Implementacija

1. **Novi modul `src/server/security/kms.ts`**:
    ```typescript
    import { KMSClient, GenerateDataKeyCommand, DecryptCommand } from "@aws-sdk/client-kms";

    const kms = new KMSClient({ region: serverEnv.AWS_REGION });
    const KEY_ID = serverEnv.PROPERTYDESK_KMS_KEY_ID;  // "arn:aws:kms:eu-central-1:..."

    export async function kmsGenerateDek(): Promise<{ plaintext: Buffer; wrapped: Buffer }> {
      const r = await kms.send(new GenerateDataKeyCommand({
        KeyId: KEY_ID,
        KeySpec: "AES_256",
      }));
      return { plaintext: Buffer.from(r.Plaintext!), wrapped: Buffer.from(r.CiphertextBlob!) };
    }

    export async function kmsDecryptDek(wrapped: Buffer): Promise<Buffer> {
      const r = await kms.send(new DecryptCommand({
        KeyId: KEY_ID,
        CiphertextBlob: wrapped,
      }));
      return Buffer.from(r.Plaintext!);
    }
    ```

2. **`field-encryption.ts`** — `encryptField` i `decryptField` postaju async; interno koriste `kmsGenerateDek` / `kmsDecryptDek`. Cache DEK-ova u memoriji par minuta (TTL 300 s) da smanjimo KMS troškove.

3. **`envelope.ts`** — isto (svaki envelope već radi per-file DEK; sada DEK ide kroz KMS umesto `encryptField`).

4. **Format ciphertext-a** — ostaje `v1.*` jer je struktura ista. Samo "ko wrap-uje DEK" se menja (lokalni ključ → KMS CMK). Postojeći blobovi ostaju čitljivi samo dok postoji lokalni `DATA_ENCRYPTION_KEY`. Zbog toga:

5. **Migracija**:
    - Dodati `v2.*` format: `v2.<wrappedDekLen>.<wrappedDek>.<iv>.<tag>.<ct>`.
    - `decryptField` pokušava prvo `v1` (lokalni ključ, ako postoji), onda `v2` (KMS).
    - `encryptField` piše `v2.*`.
    - Background job `prisma/scripts/rewrap-v1-to-v2.ts` prolazi kroz sve redove sa `*Enc LIKE 'v1.%'` i prepisuje ih kao `v2.*`.
    - Posle 100% migracije: ukloniti `DATA_ENCRYPTION_KEY` iz env-a.

### Nove env promenljive

| Env | Vrednost |
|---|---|
| `AWS_REGION` | `eu-central-1` |
| `AWS_ACCESS_KEY_ID` | IAM user sa `kms:GenerateDataKey`, `kms:Decrypt` na jedan konkretan CMK |
| `AWS_SECRET_ACCESS_KEY` | tajna |
| `PROPERTYDESK_KMS_KEY_ID` | ARN specifičnog CMK-a (`arn:aws:kms:eu-central-1:123:key/abc-def`) |

Alternativno (preporučeno u Nivou 3): **IAM instance profile** vezan za VPS → nema access key u env-u.

### CloudTrail alarmi

AWS CloudWatch rules na KMS događajima:
- `kms:Decrypt` više od 100 poziva u 5 min sa jednog izvora → paging.
- `kms:Decrypt` iz IP adrese izvan `my/demo/staging` VPS-a → paging.
- Odbijen `kms:Decrypt` (nedovoljan permission) → paging.

### Posledice

| Scenario | Nivo 1 (trenutno) | Nivo 2 (posle PR E) |
|---|---|---|
| Procurenje `.env` sa VPS-a | **Fatalno** — svi podaci dešifrovani. | **Bez posledica** — env ne sadrži ključ. |
| Procurenje DB dump-a | OK (šifrovano). | OK. |
| Procurenje DB dump-a + `.env` | Fatalno. | Bez posledica. |
| Napadač ima root na VPS-u | Fatalno u memoriji — može da izvadi ključ. | **Delimično** — može da napravi `Decrypt` pozive dok ima root. **CloudTrail detektuje neobične stope.** |
| Napadač ima AWS access key | N/A | Fatalno — standardni AWS problem; rotacija IAM ključeva. |

---

## PR F — Per-tenant KMS + Postgres RLS (Nivo 3)

### Cilj

Enterprise-grade garancija:

1. **Jedan KMS CMK po organizaciji.** Kriptografsko brisanje za "zaboravi me" (`kms:ScheduleKeyDeletion` — pending 7 dana → nepovratan gubitak svih podataka te org, zadovoljava GDPR Art 17 u potpunosti).
2. **Postgres Row-Level Security policy** `USING (organization_id = current_setting('app.org_id')::uuid)` na svim tabelama sa `organizationId` — druga linija odbrane pored app-level provera.
3. **mTLS između Node-a i Supabase baze** — klijentski sertifikat pored konekcijskog string-a.

### Kada

- Postoji potpisan enterprise ugovor koji to zahteva (procenjeno Q2 2027).
- Per-tenant KMS košta ~$1/mes. po organizaciji — oko 100 enterprise org-a bi bilo $100/mes.

### Arhitektura (skica)

```
Organization.kmsKeyId  (dodaje se u Prisma schema)
    nullable — null znači "koristi platform default CMK (iz PR E)"
    za enterprise ugovore: explicit ARN specifičnog CMK-a

encryptField(value, orgId) → KMS CMK iz Organization.kmsKeyId → wrap DEK
decryptField(ct, orgId) → KMS CMK iz Organization.kmsKeyId → unwrap DEK

RLS: svaki Prisma session postavlja `SET app.org_id = '<uuid>'`
     u beginTransaction hook-u — service layer već ima organizationId
     u `requirePermission` kontekstu.
```

### Scheduled key deletion workflow

1. Organizacija traži GDPR "zaboravi me".
2. SUPER_ADMIN pokreće `pnpm org:kms-delete --org=<id> --confirm`.
3. Skripta:
   - Audit log zapis.
   - `kms:ScheduleKeyDeletion` sa `PendingWindowInDays: 7`.
   - Nalog organizacije u `DEACTIVATED` status.
4. Posle 7 dana AWS automatski uništi CMK. Svi `*Enc` zapisi u DB postaju kriptografski beskorisni.
5. Opciono: posle brisanja CMK, obriši sve `*Enc`, `encryptedDek`, S3 fajlove za tu org da se smanji skladište.

**Prednost nad "obriši redove iz baze":** CloudTrail zapisi + hash-ovi mogu da ostanu za audit svrhe — a oni ionako ne otkrivaju PII.

---

## Mikrofaze (paralelne, mogu ići u bilo kom redu)

Ovo nisu PR-ovi "nivoa enkripcije" — ovo su dopune koje čine sistem *stvarno dobrim*.

### M1 — Log scrubbing

**Problem:** pri izuzetku, Node često loguje punu Prisma data payload-u. Ako `data.jmbgEnc = "v1...."`, logovi sadrže ciphertext. Nije fatalno (šum), ali ni elegantno.

**Rešenje:** u `src/lib/logger/*` dodati filter koji maskira svaku vrednost koja matchuje `^v1\.|^v2\.|^fp1\.` kao `[REDACTED-CIPHERTEXT]`. Testirati.

### M2 — Field-level RBAC

**Problem:** svi User-i u organizaciji vide pun JMBG. SITE vs BUYER vs MANAGER role treba da imaju različite nivoe.

**Predlog permission-a:**

| Permission | Šta otkriva |
|---|---|
| `buyer.read.pii_full` | Pun JMBG (`1234567890123`). |
| `buyer.read.pii_masked` | Maskiran (`1234•••••••3`). |
| `buyer.read` | Nema JMBG uopšte (polje se ne vraća). |

Default matrica: OWNER / ADMIN → `pii_full`; MANAGER → `pii_masked`; AGENT → `pii_masked`; ostali bez.

Implementacija: u `readBuyerPii` prihvati `actorRole` i primeni masking policy. API endpoint-i već imaju `ctx.session.user` — treba proslediti do servisa.

### M3 — Rate limit na KMS Decrypt pozive

**Problem** (tek posle PR E): napadač sa app session-om može da pozove `GET /api/v1/buyers?page=1` mnogo puta → svaki poziv dekriptuje N kupaca → trošak + sumnjivo.

**Rešenje:** per-user bucket koji broji "kupaca dekriptovanih u poslednjih 60 s". Threshold 1000. Prekoračenje → 429 + audit log.

### M4 — Rotacioni runbook

**Trenutno:** rotacija ključa teoretski radi (v1→v2 format) ali nikad nije testirana end-to-end.

**Zadatak:**

1. Napiši Playwright scenarijo koji: generiše novi dev key → pokreće `rewrap` skriptu → verifikuje da svi novi redovi imaju `v2.*` → stari ključ se briše → svi reads/writes rade.
2. Dokumentuj u `docs/security/kljuc-rotacija-runbook.md` sa jasnim koracima za produkciju.

### M5 — Automatizovana provera plaintext leak-ova

**Problem:** sutra neko doda `buyer.jmbg: input.jmbg` (bez `buyerPiiPatch`-a). Posle PR D-a, kolona ne postoji — TSC će viknuti. Ali šta ako se koristi raw SQL kroz `prisma.$queryRaw` — tada je plaintext opet moguć.

**Rešenje:**

- Pre-commit hook koji skenira diff na `$queryRaw` + reči kao `jmbg`, `iban`, `taxId` kao substring → traži human review.
- Unit test u `src/server/security/sanity.test.ts` koji snima `grep` za sumnjive patterne i pada ako su dodate nove pojavnice.

### M6 — KYC retention cron

**Trenutno:** `docs/kyc.md` kaže "5 godina retention" ali nije automatizovano.

**Zadatak:** cron job `POST /api/v1/jobs/purge-old-kyc` koji briše `Document.category = KYC` čiji `createdAt < NOW() - INTERVAL '5 years'` i kupac više nema aktivnih prodaja. Audit zapis. Dokumentovano.

### M7 — Backup validacija (šta se dešava kad izgubim ključ)

**Problem:** testirali smo da enkripcija radi. Nismo testirali da **backup + ključ zajedno** daju restore. A jedan dan sutra restore je *jedini* alat za povraćaj.

**Zadatak:**

1. Mesečni cron: napravi backup prod baze, restore-uj u izolovanu testnu instancu, pokreni app sa testnim ključem (isti kao prod), smoke-test da buyer listing radi i vraća plaintext JMBG.
2. Ako ne prolazi → paging dok se ne reši.

### M8 — 2FA za pristup produkciji

**Trenutno:** svaki ko ima SUPER_ADMIN može da impersonira bilo koju org → vidi svaki JMBG. 2FA je opciono.

**Zadatak:** za SUPER_ADMIN naloge 2FA je **obavezno**. Dodatno — impersonate sesija traje maksimum 15 min, audit zapis kao i do sada.

### M9 — Incident response za compromised key

**Zadatak:** napisati `docs/security/incident-key-leak.md` sa exact runbook-om:

1. Procuri `DATA_ENCRYPTION_KEY` → obavezni koraci u narednih 60 min.
2. Procuri `SEARCH_FINGERPRINT_KEY` → obavezni koraci.
3. Procuri `BILLING_SECRET_KEY` → SEF API ključ promeniti.
4. Kompromitovan VPS → rotate SSH + SSL + DB + sve KMS access.

Sa realnim komandama, ne frazama.

---

## Vremenski raspored (predloženo)

| Datum | PR / Faza |
|---|---|
| 18. dec 2026 → 1. jan 2027 | **Posmatranje** stabilnog dual-write-a. Nema koda. |
| 2–5. jan 2027 | **PR D** — drop plaintext. Zatvara "Nivo 1 kompletno". |
| jan 2027 | M1 (log scrubbing), M2 (field RBAC), M5 (plaintext leak check) |
| feb 2027 | M4 (rotacioni runbook), M7 (backup validacija), M6 (KYC retention) |
| Q2 2027 ili po enterprise ugovoru | **PR E** — AWS KMS (Nivo 2) |
| Q2 2027 ili po enterprise ugovoru | M3 (KMS rate limit), M9 (incident runbook) |
| Q3 2027 ili po konkretnom enterprise ugovoru | **PR F** — per-tenant KMS + RLS (Nivo 3) |

---

## Kriterijum "stvarno dobra enkripcija"

Posle svega gornjeg, PropertyDesk zadovoljava:

| Standard / zahtev | Pokriveno? |
|---|---|
| GDPR Art 32 "appropriate technical measures" | ✅ Nivo 1 (trenutno), ✅ Nivo 2 (posle PR E) |
| GDPR Art 17 "zaboravi me" bez ostatka u backup-ima | ✅ Nivo 3 (posle PR F, kriptografskim brisanjem) |
| ZZPL (Srbija) čl. 42 "mere zaštite" | ✅ Nivo 1 |
| ISO 27001 A.10 (crypto) | ✅ Nivo 2 |
| SOC 2 Type II "Confidentiality" criterion | ✅ Nivo 2 sa CloudTrail-om |
| Enterprise RFP "customer-managed keys" | ✅ Nivo 3 |

---

## FAQ

### Zašto ne pređemo odmah na KMS umesto da tri PR-a (A/B/C/D) prolazimo kroz lokalni ključ?

Zato što **KMS-poziv na svaki read je skuplji** — i u latenciji (par ms po pozivu) i u novcu ($0.03 za 10k poziva). Lokalni ključ je dovoljan dok ne dobijemo enterprise ugovore koji eksplicitno traže customer-managed keys.

### Zašto `BILLING_SECRET_KEY` i `DATA_ENCRYPTION_KEY` nisu isti ključ?

Namerno. SEF API ključ se rotira kad SEF to kaže (jednom godišnje, obično). PII ključ se rotira po našem rasporedu ili pri incidentu. Kad bi delili ključ, rotacija jednog bi zahtevala rotaciju i drugog — dvostruko pominjanje pogrešnog (ne dozvoli).

### Šta ako Supabase ode offline — možemo li iz backup-a bez ključa da vratimo bilo šta?

Non-PII polja: da (plaintext su). PII polja: ne, bez `DATA_ENCRYPTION_KEY`-a su samo šum. Zato ključ ima SVOJ backup (`propertydesk-encryption-keys.txt` u cursor agent store-u + GitHub Actions). **Obe stvari moraju da postoje da bi restore uspeo.**

### Da li PR D menja performanse?

Marginalno. Prisma vraća manje bajtova (plaintext kolona više ne postoje). Dekripcija je već u read-path-u od PR C (~1μs po polju). Tipičan `GET /api/v1/buyers?page=1` (50 kupaca × 3 polja = 150 dekripcija) = ~150μs overhead. Nemerljivo.
