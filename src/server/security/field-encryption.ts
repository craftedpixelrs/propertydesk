import "server-only";

import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";

import { serverEnv } from "@/lib/env";

/**
 * Enkripcija osetljivih polja u bazi.
 *
 * Koristimo AES-256-GCM (autentifikovana enkripcija). Format ciphertext-a je
 * samo-opisujuci base64 blob:
 *
 *   `v1.<iv-base64>.<tag-base64>.<ciphertext-base64>`
 *
 * Prefiks `v1` dozvoljava evoluciju formata (v2…) bez rusenja zapisa
 * koji su vec u bazi. Cilj: kada neko dobije DB dump, dobije samo
 * ciphertext — bez `DATA_ENCRYPTION_KEY` ne moze ga rastaviti.
 *
 * Pored enkripcije, modul izvodi i deterministicki HMAC "fingerprint"
 * (`searchHash`) koji omogucava egzaktnu pretragu bez otkrivanja
 * plaintext-a: u bazi stoji `jmbg_enc` + `jmbg_hash`, upit ide po hash-u.
 *
 * Kljucevi:
 *  - `DATA_ENCRYPTION_KEY`     — 32B (base64), AES ključ za polja.
 *  - `SEARCH_FINGERPRINT_KEY`  — 32B (base64), HMAC ključ za pretragu.
 *
 * U dev / test okruzenju oba se deterministicki izvode iz
 * `BETTER_AUTH_SECRET` kako bi lokalni setup radio bez dodatne
 * konfiguracije. U produkciji su oba obavezna.
 */

const ALGO = "aes-256-gcm";
const IV_LEN = 12; // GCM standard
const TAG_LEN = 16; // GCM auth tag
const KEY_LEN = 32; // AES-256

export const FIELD_CIPHERTEXT_PREFIX = "v1";
export const FIELD_FINGERPRINT_PREFIX = "fp1";

let cachedDataKey: Buffer | null = null;
let cachedFingerprintKey: Buffer | null = null;

function deriveDevKey(label: string): Buffer {
  const source = serverEnv.BETTER_AUTH_SECRET ?? "propertydesk-dev";
  return createHash("sha256").update(`${label}/${source}`, "utf8").digest();
}

function loadBase64Key(raw: string | undefined, envName: string): Buffer | null {
  if (!raw || raw.trim().length === 0) return null;
  const buf = Buffer.from(raw, "base64");
  if (buf.length !== KEY_LEN) {
    throw new Error(`${envName} must decode to exactly ${KEY_LEN} bytes; got ${buf.length}`);
  }
  return buf;
}

function loadDataKey(): Buffer {
  if (cachedDataKey) return cachedDataKey;
  const configured = loadBase64Key(serverEnv.DATA_ENCRYPTION_KEY, "DATA_ENCRYPTION_KEY");
  if (configured) {
    cachedDataKey = configured;
    return cachedDataKey;
  }
  if (serverEnv.NODE_ENV === "production") {
    throw new Error(
      "DATA_ENCRYPTION_KEY is required in production. Generate one with " +
        "`node -e \"console.log(require('crypto').randomBytes(32).toString('base64'))\"`.",
    );
  }
  cachedDataKey = deriveDevKey("field-data-key");
  return cachedDataKey;
}

function loadFingerprintKey(): Buffer {
  if (cachedFingerprintKey) return cachedFingerprintKey;
  const configured = loadBase64Key(serverEnv.SEARCH_FINGERPRINT_KEY, "SEARCH_FINGERPRINT_KEY");
  if (configured) {
    cachedFingerprintKey = configured;
    return cachedFingerprintKey;
  }
  if (serverEnv.NODE_ENV === "production") {
    throw new Error(
      "SEARCH_FINGERPRINT_KEY is required in production. Generate one with " +
        "`node -e \"console.log(require('crypto').randomBytes(32).toString('base64'))\"`.",
    );
  }
  cachedFingerprintKey = deriveDevKey("field-fingerprint-key");
  return cachedFingerprintKey;
}

/**
 * Enkriptuj plaintext polje. Prazan string / null / undefined vracaju null
 * kako bi se pass-through vrednost "ocisceno polje" ponasala prirodno.
 */
export function encryptField(plaintext: string | null | undefined): string | null {
  if (plaintext == null) return null;
  const value = String(plaintext);
  if (value.length === 0) return null;
  const key = loadDataKey();
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv(ALGO, key, iv);
  const enc = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${FIELD_CIPHERTEXT_PREFIX}.${iv.toString("base64")}.${tag.toString("base64")}.${enc.toString("base64")}`;
}

/**
 * Dekriptuj vrednost prethodno proizvedenu sa `encryptField`.
 * Baca gresku ako je ciphertext iskvaren ili je GCM tag netacan.
 */
export function decryptField(ciphertext: string | null | undefined): string | null {
  if (!ciphertext) return null;
  const parts = ciphertext.split(".");
  if (parts.length !== 4 || parts[0] !== FIELD_CIPHERTEXT_PREFIX) {
    throw new Error("Malformed field ciphertext (version/parts mismatch)");
  }
  const [, ivB64, tagB64, encB64] = parts;
  if (!ivB64 || !tagB64 || !encB64) {
    throw new Error("Malformed field ciphertext (missing components)");
  }
  const iv = Buffer.from(ivB64, "base64");
  const tag = Buffer.from(tagB64, "base64");
  const enc = Buffer.from(encB64, "base64");
  if (iv.length !== IV_LEN || tag.length !== TAG_LEN) {
    throw new Error("Malformed field ciphertext (bad iv/tag length)");
  }
  const key = loadDataKey();
  const decipher = createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(tag);
  const dec = Buffer.concat([decipher.update(enc), decipher.final()]);
  return dec.toString("utf8");
}

/**
 * Normalizuj vrednost pre HMAC-a tako da "John@Example.COM " i
 * "john@example.com" imaju isti fingerprint. Poziva se i pri upisu i
 * pri pretrazi. Za cisto numericka polja (JMBG) normalizacija je samo
 * trim; za email/tekst — trim + lowercase.
 */
export function normalizeForSearch(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * HMAC-SHA256 fingerprint za egzaktnu pretragu po enkriptovanom polju.
 * Vraca kratki URL-safe string (fp1.base64url). Determinisicki za istu
 * ulaznu vrednost; otporan na "da li je plaintext u bazi?" napade jer
 * napadac koji ima SAMO DB nema `SEARCH_FINGERPRINT_KEY`.
 *
 * Nikada ne cuvaj plaintext zajedno sa fingerprint-om — vec samo
 * `*Enc` (ciphertext) + `*Hash` (ovo).
 */
export function searchHash(value: string | null | undefined): string | null {
  if (value == null) return null;
  const normalized = normalizeForSearch(String(value));
  if (normalized.length === 0) return null;
  const key = loadFingerprintKey();
  const h = createHmac("sha256", key).update(normalized, "utf8").digest();
  // base64url, bez padding-a — sigurno za kolone i URL-ove.
  const b64 = h.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${FIELD_FINGERPRINT_PREFIX}.${b64}`;
}

/**
 * Pomocna: enkriptuj + fingerprint za polja po kojima tražimo (JMBG, email).
 * Idempotent: pozivanje nad vec-enkriptovanom vrednoscu baca gresku jer
 * ulaz mora biti plaintext.
 */
export function encryptSearchable(plaintext: string | null | undefined): {
  ciphertext: string | null;
  fingerprint: string | null;
} {
  if (plaintext == null) return { ciphertext: null, fingerprint: null };
  const value = String(plaintext);
  if (value.length === 0) return { ciphertext: null, fingerprint: null };
  if (value.startsWith(`${FIELD_CIPHERTEXT_PREFIX}.`)) {
    throw new Error(
      "encryptSearchable received an already-encrypted value; " + "pass the plaintext instead.",
    );
  }
  return {
    ciphertext: encryptField(value),
    fingerprint: searchHash(value),
  };
}

/**
 * Maskirani pregled za admin UI. Nikada ne vraca plaintext.
 */
export function maskField(ciphertext: string | null | undefined): string {
  if (!ciphertext) return "";
  return "••••••••";
}

/**
 * Pomocna za CI/CD provere: generiše dve nove 32B base64 vrednosti.
 * Pokreni:
 *
 *   node -e "const m=require('./src/server/security/field-encryption.js'); \
 *     console.log(m.generateKeys())"
 */
export function generateKeys(): { DATA_ENCRYPTION_KEY: string; SEARCH_FINGERPRINT_KEY: string } {
  return {
    DATA_ENCRYPTION_KEY: randomBytes(KEY_LEN).toString("base64"),
    SEARCH_FINGERPRINT_KEY: randomBytes(KEY_LEN).toString("base64"),
  };
}

/**
 * Samo-za-testove: isprazni memoirani ključ.
 */
export function _resetFieldEncryptionForTests(): void {
  cachedDataKey = null;
  cachedFingerprintKey = null;
}
