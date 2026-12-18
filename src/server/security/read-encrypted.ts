import "server-only";

import { decryptField } from "./field-encryption";

/**
 * Nivo 1 "flip reads" sloj.
 *
 * Posle PR A (dual-write) i PR B (envelope za fajlove), aplikacija je
 * poČela da upisuje osetljiva polja i kao plaintext (`jmbg`, `iban`, ...)
 * i kao ciphertext (`jmbgEnc`, `ibanEnc`, ...). Ovde pretvarmo *čitanje*
 * iz plaintext kolone u čitanje iz ciphertext kolone, **sa fallback**-om
 * na plaintext za zapise koje PR A još nije dodirnuo.
 *
 * Posle PR D (drop plaintext), plaintext kolone više ne postoje — ove
 * funkcije će se oslanjati isključivo na `*Enc` polje. Funkcija ostaje
 * ista; samo zato što su je svi pozivaoci prošli, nije potrebno dirati
 * app layer kada budemo dropovali plaintext.
 *
 * Fallback redosled za svako polje:
 *   1. ako je `*Enc` postavljeno -> `decryptField(*Enc)`
 *   2. ako je `decryptField` vratio null (prazan ciphertext) -> plaintext
 *   3. ako nijedno nije postavljeno -> null
 */

function prefer(enc: string | null | undefined, plain: string | null | undefined): string | null {
  if (enc) {
    const decrypted = decryptField(enc);
    if (decrypted != null) return decrypted;
  }
  return plain ?? null;
}

// ---- Buyer ---------------------------------------------------------------

export interface BuyerPiiReadable {
  jmbg?: string | null;
  jmbgEnc?: string | null;
  identityNumber?: string | null;
  identityNumberEnc?: string | null;
  taxId?: string | null;
  taxIdEnc?: string | null;
}

export interface BuyerPiiResolved {
  jmbg: string | null;
  identityNumber: string | null;
  taxId: string | null;
}

export function readBuyerPii(row: BuyerPiiReadable): BuyerPiiResolved {
  return {
    jmbg: prefer(row.jmbgEnc, row.jmbg),
    identityNumber: prefer(row.identityNumberEnc, row.identityNumber),
    taxId: prefer(row.taxIdEnc, row.taxId),
  };
}

/**
 * Vrati potpuno isti objekat, ali sa `jmbg`/`identityNumber`/`taxId`
 * poljima koja su rešena kroz `readBuyerPii`. Idempotentno.
 */
export function withBuyerPii<T extends BuyerPiiReadable>(row: T): T & BuyerPiiResolved {
  return { ...row, ...readBuyerPii(row) };
}

// ---- BillingBankAccount --------------------------------------------------

export interface BankAccountPiiReadable {
  accountNumber?: string | null;
  accountNumberEnc?: string | null;
  iban?: string | null;
  ibanEnc?: string | null;
  swiftBic?: string | null;
  swiftBicEnc?: string | null;
}

export interface BankAccountPiiResolved {
  accountNumber: string | null;
  iban: string | null;
  swiftBic: string | null;
}

export function readBankAccountPii(row: BankAccountPiiReadable): BankAccountPiiResolved {
  return {
    accountNumber: prefer(row.accountNumberEnc, row.accountNumber),
    iban: prefer(row.ibanEnc, row.iban),
    swiftBic: prefer(row.swiftBicEnc, row.swiftBic),
  };
}

export function withBankAccountPii<T extends BankAccountPiiReadable>(
  row: T,
): T & BankAccountPiiResolved {
  return { ...row, ...readBankAccountPii(row) };
}

// ---- ProjectParty --------------------------------------------------------

export interface ProjectPartyPiiReadable {
  taxId?: string | null;
  taxIdEnc?: string | null;
  iban?: string | null;
  ibanEnc?: string | null;
}

export interface ProjectPartyPiiResolved {
  taxId: string | null;
  iban: string | null;
}

export function readProjectPartyPii(row: ProjectPartyPiiReadable): ProjectPartyPiiResolved {
  return {
    taxId: prefer(row.taxIdEnc, row.taxId),
    iban: prefer(row.ibanEnc, row.iban),
  };
}

export function withProjectPartyPii<T extends ProjectPartyPiiReadable>(
  row: T,
): T & ProjectPartyPiiResolved {
  return { ...row, ...readProjectPartyPii(row) };
}
