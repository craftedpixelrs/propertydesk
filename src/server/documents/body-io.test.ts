// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";

import {
  ENCRYPTED_DOCUMENT_CATEGORIES,
  prepareDocumentUploadBody,
  shouldEncryptCategory,
} from "./body-io";
import { envelopeDecrypt, looksLikeEnvelopeV1 } from "@/server/security/envelope";
import { _resetFieldEncryptionForTests } from "@/server/security/field-encryption";

afterEach(() => {
  _resetFieldEncryptionForTests();
});

describe("documents/body-io", () => {
  describe("category policy", () => {
    it("encrypts sensitive categories", () => {
      for (const c of [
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
      ] as const) {
        expect(shouldEncryptCategory(c)).toBe(true);
        expect(ENCRYPTED_DOCUMENT_CATEGORIES.has(c)).toBe(true);
      }
    });

    it("does NOT encrypt gallery / public categories", () => {
      for (const c of ["PROJECT", "UNIT", "BUILDING", "ASSEMBLY", "OTHER"] as const) {
        expect(shouldEncryptCategory(c)).toBe(false);
      }
    });
  });

  describe("prepareDocumentUploadBody", () => {
    it("passes PROJECT through unchanged (plaintext)", () => {
      const body = Buffer.from("not sensitive");
      const r = prepareDocumentUploadBody("PROJECT", body);
      expect(r.bodyForStorage.equals(body)).toBe(true);
      expect(r.encryptedDek).toBeNull();
      expect(r.plaintextSize).toBe(body.byteLength);
    });

    it("wraps KYC through envelope (ciphertext + DEK)", () => {
      const body = Buffer.from("very private PDF content");
      const r = prepareDocumentUploadBody("KYC", body);
      expect(r.bodyForStorage.equals(body)).toBe(false);
      expect(looksLikeEnvelopeV1(r.bodyForStorage)).toBe(true);
      expect(r.encryptedDek).toMatch(/^v1\./);
      expect(r.plaintextSize).toBe(body.byteLength);
      const roundTrip = envelopeDecrypt(r.bodyForStorage, r.encryptedDek!);
      expect(roundTrip.equals(body)).toBe(true);
    });

    it("plaintextSize always reflects the ORIGINAL body size", () => {
      const body = Buffer.alloc(5000, 0x42);
      const kyc = prepareDocumentUploadBody("KYC", body);
      const proj = prepareDocumentUploadBody("PROJECT", body);
      expect(kyc.plaintextSize).toBe(5000);
      expect(proj.plaintextSize).toBe(5000);
    });
  });
});
