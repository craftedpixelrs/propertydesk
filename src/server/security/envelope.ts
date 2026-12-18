import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

import { encryptField, decryptField } from "@/server/security/field-encryption";

/**
 * Envelope enkripcija za fajlove.
 *
 * Model (industrijski standard, isto sto radi AWS KMS GenerateDataKey):
 *  1. Za svaki fajl generiše se *novi*, 32B DEK (Data Encryption Key).
 *  2. Fajl se enkriptuje AES-256-GCM-om sa tim DEK-om.
 *  3. DEK se wrap-uje master ključem (`DATA_ENCRYPTION_KEY` iz
 *     `field-encryption.ts`) i cuva uz fajl kao `encryptedDek` string.
 *
 * Zasto per-file DEK?
 *  - Kompromitacija jednog DEK-a (ako do toga dodje kroz grešku u
 *    kodu) otkriva SAMO taj jedan fajl.
 *  - Omogucava buducu KMS migraciju: DEK ostaje isti, menja se samo
 *    "ko wrap-uje DEK" (lokalni master → KMS). Postojeci blobovi se
 *    ne moraju dirati.
 *  - Jedinstven IV po fajlu — nema rizika od ponovljenog IV-a na
 *    istom ključu.
 *
 * Format serializovanog cipherteksta:
 *
 *   `v1` (1B)  — verzija shema
 *   `iv`   (12B)  — nasumičan za svaki poziv
 *   `tag`  (16B)  — GCM auth tag (postavlja se `getAuthTag()`)
 *   `data` (N B)  — enkriptovani sadržaj
 *
 * Objedinjeno kao jedan `Buffer`. Pogodno za direktno pisanje u
 * S3 / local file system — nije potrebna dodatna kolona osim
 * `encryptedDek`.
 */

const ALGO = "aes-256-gcm";
const IV_LEN = 12;
const TAG_LEN = 16;
const DEK_LEN = 32;
const HEADER_LEN = 1; // version byte
const HEADER_VERSION = 0x01;

export interface EnvelopeEncryptResult {
  /**
   * Ciphertext koji ide u S3 / file system. Vec sadrzi version/iv/tag/data.
   */
  ciphertext: Buffer;
  /**
   * Wrap-ovan DEK za cuvanje u DB uz zapis o fajlu.
   * Format: `v1.<iv>.<tag>.<base64 DEK>` (isti kao `encryptField`).
   */
  encryptedDek: string;
  /**
   * Velicina plaintext-a (bez GCM overhead-a) — korisno za
   * `Document.size` kolonu da i dalje prikazuje stvarnu velicinu
   * fajla, a ne velicinu ciphertext-a.
   */
  plaintextSize: number;
}

/**
 * Enkriptuj telo fajla envelope-om. Ciphertext i `encryptedDek` se
 * cuvaju ODVOJENO: ciphertext u S3 / local storage, `encryptedDek`
 * u DB. Bez oba nije moguce dekriptovati.
 */
export function envelopeEncrypt(plaintext: Buffer | Uint8Array): EnvelopeEncryptResult {
  const body = Buffer.isBuffer(plaintext) ? plaintext : Buffer.from(plaintext);
  const dek = randomBytes(DEK_LEN);
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv(ALGO, dek, iv);
  const enc = Buffer.concat([cipher.update(body), cipher.final()]);
  const tag = cipher.getAuthTag();

  const header = Buffer.from([HEADER_VERSION]);
  const ciphertext = Buffer.concat([header, iv, tag, enc]);

  // Wrap DEK master ključem. `encryptField` zove plaintext, pa dajemo
  // base64 reprezentaciju DEK-a — kratko, UTF-8-clean, a "povratni"
  // decryptField vratice taj isti base64 string.
  const encryptedDek = encryptField(dek.toString("base64"));
  if (!encryptedDek) {
    throw new Error("envelopeEncrypt: encryptField returned null for DEK");
  }

  // Istrebi plaintext DEK iz memorije sto pre.
  dek.fill(0);

  return { ciphertext, encryptedDek, plaintextSize: body.byteLength };
}

/**
 * Dekriptuj ciphertext proizveden `envelopeEncrypt`-om. `encryptedDek`
 * mora biti onaj koji je vracen zajedno sa ciphertext-om. Baca gresku
 * ako je GCM tag netacan (fajl je izmenjen) ili ako DEK ne dekriptuje.
 */
export function envelopeDecrypt(ciphertext: Buffer, encryptedDek: string): Buffer {
  if (!Buffer.isBuffer(ciphertext)) {
    throw new Error("envelopeDecrypt: ciphertext must be a Buffer");
  }
  if (ciphertext.length < HEADER_LEN + IV_LEN + TAG_LEN) {
    throw new Error("envelopeDecrypt: ciphertext is too short");
  }
  const version = ciphertext.readUInt8(0);
  if (version !== HEADER_VERSION) {
    throw new Error(`envelopeDecrypt: unsupported envelope version ${version}`);
  }
  const iv = ciphertext.subarray(HEADER_LEN, HEADER_LEN + IV_LEN);
  const tag = ciphertext.subarray(HEADER_LEN + IV_LEN, HEADER_LEN + IV_LEN + TAG_LEN);
  const data = ciphertext.subarray(HEADER_LEN + IV_LEN + TAG_LEN);

  const dekB64 = decryptField(encryptedDek);
  if (!dekB64) {
    throw new Error("envelopeDecrypt: unable to unwrap DEK");
  }
  const dek = Buffer.from(dekB64, "base64");
  if (dek.length !== DEK_LEN) {
    throw new Error("envelopeDecrypt: unwrapped DEK has invalid length");
  }

  try {
    const decipher = createDecipheriv(ALGO, dek, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(data), decipher.final()]);
    return plaintext;
  } finally {
    dek.fill(0);
  }
}

/**
 * Da li je dati "storageKey ciphertext header" validan envelope v1?
 * Korisno pre citanja: ako fajl ne pocinje header-om `0x01`, znaci da
 * je nasledjen (neenkriptovan) i treba ga tretirati kao raw bytes.
 */
export function looksLikeEnvelopeV1(buffer: Buffer): boolean {
  if (buffer.length < HEADER_LEN + IV_LEN + TAG_LEN) return false;
  return buffer.readUInt8(0) === HEADER_VERSION;
}
