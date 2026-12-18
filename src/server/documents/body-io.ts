import "server-only";

import type { DocumentCategory } from "@prisma/client";

import { envelopeDecrypt, envelopeEncrypt, looksLikeEnvelopeV1 } from "@/server/security/envelope";
import { storage } from "@/server/storage";

/**
 * Enkripcija dokumenata (envelope per fajl).
 *
 * Kategorije koje SADRŽE osetljive licne / finansijske podatke se
 * enkriptuju pri upload-u. Blago osetljive kategorije koje se sluze
 * kroz direct-S3 signed URL (galerije, cover slike) **ostaju neenkriptovane**
 * jer bi inace prestale da rade kao public preview-i.
 *
 * Granica je svesno postavljena: ako imas slucaj kada BUYER kategorija
 * mora da bude javno dostupna slika, prevuci ga u PROJECT (ili dodaj
 * novu kategoriju). Default = sigurno.
 */
export const ENCRYPTED_DOCUMENT_CATEGORIES: ReadonlySet<DocumentCategory> = new Set([
  "KYC",
  "BUYER",
  "SALE",
  "RESERVATION",
  "PAYMENT",
  "AGENCY",
  "COMMISSION",
  "INVOICE",
  "DUES",
  "TICKET",
]);

export function shouldEncryptCategory(category: DocumentCategory): boolean {
  return ENCRYPTED_DOCUMENT_CATEGORIES.has(category);
}

export interface PreparedUploadBody {
  /** Bajtovi koji ce zaista zavrsiti u object storage-u. */
  bodyForStorage: Buffer;
  /** Wrap-ovan DEK za upis u Document.encryptedDek, ili `null` za plaintext. */
  encryptedDek: string | null;
  /** Stvarna velicina korisnikovog fajla — ide u `Document.size`. */
  plaintextSize: number;
}

/**
 * Priprema telo za upis u storage. Ako kategorija osetljiva, envelope
 * enkriptuje bajtove i vraca ciphertext + wrap-ovan DEK. U suprotnom
 * vraca ulaz nepromenjen i `encryptedDek = null`.
 */
export function prepareDocumentUploadBody(
  category: DocumentCategory,
  body: Buffer,
): PreparedUploadBody {
  if (!shouldEncryptCategory(category)) {
    return { bodyForStorage: body, encryptedDek: null, plaintextSize: body.byteLength };
  }
  const env = envelopeEncrypt(body);
  return {
    bodyForStorage: env.ciphertext,
    encryptedDek: env.encryptedDek,
    plaintextSize: env.plaintextSize,
  };
}

/**
 * Minimalni "oblik dokumenta" koji je dovoljan citanju. Usko tipiziran
 * kako bi se mogao pozvati i sa `Document` iz Prisma-e i sa svakim
 * `select`-om koji bira samo `storageKey` i `encryptedDek`.
 */
export interface DocumentBodyRef {
  storageKey: string;
  encryptedDek: string | null;
}

/**
 * Procita bajtove dokumenta i, ako je potrebno, dekriptuje envelope.
 * Legacy (neenkriptovani) fajlovi se citaju direktno kao i do sada.
 * Baca gresku kada je `encryptedDek` postavljen ali GCM auth tag ne stima
 * (fajl u S3 je iskvaren ili neko ga je zamenio).
 */
export async function readDocumentBytes(doc: DocumentBodyRef): Promise<Buffer> {
  const raw = await storage().read(doc.storageKey);
  if (!doc.encryptedDek) {
    // Legacy: nista za raspakovati.
    return raw;
  }
  if (!looksLikeEnvelopeV1(raw)) {
    throw new Error(
      `Document ${doc.storageKey} marked as encrypted but blob is not a valid envelope v1 ciphertext`,
    );
  }
  return envelopeDecrypt(raw, doc.encryptedDek);
}

/**
 * Da li je ovaj dokument enkriptovan u storage-u? Korisno za pozivaoce
 * koji moraju da odluce izmedju signed-URL-a (ne radi za enkriptovane
 * fajlove) i stream-a kroz Node.
 */
export function isEncryptedDocument(doc: DocumentBodyRef): boolean {
  return Boolean(doc.encryptedDek);
}
