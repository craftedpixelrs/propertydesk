// @vitest-environment node
import { describe, expect, it } from "vitest";

import { decryptField } from "./field-encryption";
import { bankAccountPiiPatch, buyerPiiPatch, projectPartyPiiPatch } from "./pii-dual-write";

describe("pii-dual-write", () => {
  describe("buyerPiiPatch", () => {
    it("emits plaintext + enc + hash for a value", () => {
      const p = buyerPiiPatch({ jmbg: "1234567890123" });
      expect(p.jmbg).toBe("1234567890123");
      expect(typeof p.jmbgEnc).toBe("string");
      expect((p.jmbgEnc as string).startsWith("v1.")).toBe(true);
      expect(typeof p.jmbgHash).toBe("string");
      expect((p.jmbgHash as string).startsWith("fp1.")).toBe(true);
      expect(decryptField(p.jmbgEnc as string)).toBe("1234567890123");
    });

    it("clears all three when value is null", () => {
      const p = buyerPiiPatch({ jmbg: null });
      expect(p.jmbg).toBeNull();
      expect(p.jmbgEnc).toBeNull();
      expect(p.jmbgHash).toBeNull();
    });

    it("clears all three when value is empty string", () => {
      const p = buyerPiiPatch({ jmbg: "" });
      expect(p.jmbg).toBeNull();
      expect(p.jmbgEnc).toBeNull();
      expect(p.jmbgHash).toBeNull();
    });

    it("omits keys entirely when value is undefined (Prisma `do not touch`)", () => {
      const p = buyerPiiPatch({ jmbg: undefined });
      expect("jmbg" in p).toBe(false);
      expect("jmbgEnc" in p).toBe(false);
      expect("jmbgHash" in p).toBe(false);
    });

    it("handles all three fields independently", () => {
      const p = buyerPiiPatch({
        jmbg: "1111111111111",
        identityNumber: undefined,
        taxId: null,
      });
      // jmbg: set
      expect(p.jmbg).toBe("1111111111111");
      expect(p.jmbgEnc).toBeTruthy();
      // identityNumber: untouched
      expect("identityNumber" in p).toBe(false);
      expect("identityNumberEnc" in p).toBe(false);
      // taxId: cleared
      expect(p.taxId).toBeNull();
      expect(p.taxIdEnc).toBeNull();
      expect(p.taxIdHash).toBeNull();
    });
  });

  describe("bankAccountPiiPatch", () => {
    it("accountNumber has Enc but no Hash (not searchable)", () => {
      const p = bankAccountPiiPatch({ accountNumber: "160-123456-78" });
      expect(p.accountNumber).toBe("160-123456-78");
      expect(p.accountNumberEnc).toBeTruthy();
      expect("accountNumberHash" in p).toBe(false);
    });

    it("iban has both Enc and Hash", () => {
      const p = bankAccountPiiPatch({ iban: "RS35160005000012345678" });
      expect(p.iban).toBe("RS35160005000012345678");
      expect(p.ibanEnc).toBeTruthy();
      expect(p.ibanHash).toBeTruthy();
    });

    it("swiftBic has Enc only (not searchable, usually public anyway)", () => {
      const p = bankAccountPiiPatch({ swiftBic: "DBDBRS22" });
      expect(p.swiftBic).toBe("DBDBRS22");
      expect(p.swiftBicEnc).toBeTruthy();
      expect("swiftBicHash" in p).toBe(false);
    });
  });

  describe("projectPartyPiiPatch", () => {
    it("both taxId and iban get Enc + Hash", () => {
      const p = projectPartyPiiPatch({
        taxId: "104123456",
        iban: "RS35160005000012345678",
      });
      expect(p.taxId).toBe("104123456");
      expect(p.taxIdEnc).toBeTruthy();
      expect(p.taxIdHash).toBeTruthy();
      expect(p.iban).toBe("RS35160005000012345678");
      expect(p.ibanEnc).toBeTruthy();
      expect(p.ibanHash).toBeTruthy();
    });

    it("empty patch produces empty object", () => {
      expect(projectPartyPiiPatch({})).toEqual({});
    });
  });
});
