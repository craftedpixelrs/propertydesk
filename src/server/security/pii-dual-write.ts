import "server-only";

import { encryptField, searchHash } from "@/server/security/field-encryption";

/**
 * Pomocni helper-i za `dual-write` period enkripcije osetljivih polja.
 *
 * Svaki `*PatchFor(...)` prima parcijalan ulaz i vraca objekat koji se
 * direktno moze spread-ovati u Prisma `data:` za `create` ili `update`.
 *
 * Semantika:
 *   - `value` (string)         → plaintext upisuje kao i do sada;
 *                                paralelno popunjava `*Enc` i `*Hash`.
 *   - `null` (prazno polje)    → plaintext se postavlja na `null`;
 *                                `*Enc` i `*Hash` se takođe `null`-uju.
 *   - `undefined` (ne diraj)   → nijedno od tri polja se ne dodaje
 *                                u patch (Prisma preskace `undefined`).
 *
 * Citanja i dalje idu iz plaintext kolone. Kada backfill prođe kroz sve
 * stare redove, sledeci PR flip-uje citanja na `*Enc` + fallback.
 */

type MaybeField = string | null | undefined;

interface PiiPatch<K extends string> {
  [key: string]: unknown;
}

function paired<K extends string>(
  key: K,
  encKey: `${K}Enc`,
  hashKey: `${K}Hash` | null,
  value: MaybeField,
): Record<string, string | null | undefined> {
  if (value === undefined) {
    // Ne dodajemo ni plaintext, ni ciphertext/hash u patch.
    return {};
  }
  if (value === null || value === "") {
    // Prazna vrednost: istovremeno očistimo svaku varijantu.
    const out: Record<string, string | null> = { [key]: null, [encKey]: null };
    if (hashKey) out[hashKey] = null;
    return out;
  }
  // Vrednost prisutna: dual-write.
  const out: Record<string, string | null> = {
    [key]: value,
    [encKey]: encryptField(value),
  };
  if (hashKey) out[hashKey] = searchHash(value);
  return out;
}

/**
 * Buyer: jmbg, identityNumber, taxId — svi searchable (dobijaju `*Hash`).
 */
export function buyerPiiPatch(input: {
  jmbg?: MaybeField;
  identityNumber?: MaybeField;
  taxId?: MaybeField;
}): PiiPatch<"jmbg" | "identityNumber" | "taxId"> {
  return {
    ...paired("jmbg", "jmbgEnc", "jmbgHash", input.jmbg),
    ...paired("identityNumber", "identityNumberEnc", "identityNumberHash", input.identityNumber),
    ...paired("taxId", "taxIdEnc", "taxIdHash", input.taxId),
  };
}

/**
 * BillingBankAccount: accountNumber (nema search), iban (searchable), swiftBic (nema search).
 */
export function bankAccountPiiPatch(input: {
  accountNumber?: MaybeField;
  iban?: MaybeField;
  swiftBic?: MaybeField;
}): PiiPatch<"accountNumber" | "iban" | "swiftBic"> {
  return {
    ...paired("accountNumber", "accountNumberEnc", null, input.accountNumber),
    ...paired("iban", "ibanEnc", "ibanHash", input.iban),
    ...paired("swiftBic", "swiftBicEnc", null, input.swiftBic),
  };
}

/**
 * ProjectParty: taxId i iban — oba searchable.
 */
export function projectPartyPiiPatch(input: {
  taxId?: MaybeField;
  iban?: MaybeField;
}): PiiPatch<"taxId" | "iban"> {
  return {
    ...paired("taxId", "taxIdEnc", "taxIdHash", input.taxId),
    ...paired("iban", "ibanEnc", "ibanHash", input.iban),
  };
}
