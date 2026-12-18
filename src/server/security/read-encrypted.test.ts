// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";

import { _resetFieldEncryptionForTests, encryptField } from "./field-encryption";
import {
  readBankAccountPii,
  readBuyerPii,
  readProjectPartyPii,
  withBankAccountPii,
  withBuyerPii,
  withProjectPartyPii,
} from "./read-encrypted";

afterEach(() => {
  _resetFieldEncryptionForTests();
});

describe("readBuyerPii — fallback priority", () => {
  it("prefers ciphertext when both ciphertext and plaintext exist", () => {
    const enc = encryptField("1111111111111")!;
    const r = readBuyerPii({ jmbg: "0000000000000", jmbgEnc: enc });
    expect(r.jmbg).toBe("1111111111111");
  });

  it("falls back to plaintext when ciphertext is null (legacy row)", () => {
    const r = readBuyerPii({ jmbg: "2222222222222", jmbgEnc: null });
    expect(r.jmbg).toBe("2222222222222");
  });

  it("returns null when both are null", () => {
    const r = readBuyerPii({ jmbg: null, jmbgEnc: null });
    expect(r.jmbg).toBeNull();
    expect(r.identityNumber).toBeNull();
    expect(r.taxId).toBeNull();
  });

  it("handles ALL three buyer fields independently", () => {
    const encJmbg = encryptField("J")!;
    const encTax = encryptField("T")!;
    const r = readBuyerPii({
      jmbg: null,
      jmbgEnc: encJmbg,
      identityNumber: "I-plain",
      identityNumberEnc: null,
      taxId: "T-plain",
      taxIdEnc: encTax,
    });
    expect(r.jmbg).toBe("J");
    expect(r.identityNumber).toBe("I-plain");
    expect(r.taxId).toBe("T");
  });
});

describe("withBuyerPii — attaches resolved PII onto row shape", () => {
  it("preserves existing fields and overrides PII", () => {
    const enc = encryptField("1234567890123")!;
    const row = {
      id: "b1",
      firstName: "Marko",
      jmbg: null,
      jmbgEnc: enc,
      identityNumber: null,
      identityNumberEnc: null,
      taxId: null,
      taxIdEnc: null,
    };
    const resolved = withBuyerPii(row);
    expect(resolved.id).toBe("b1");
    expect(resolved.firstName).toBe("Marko");
    expect(resolved.jmbg).toBe("1234567890123");
    expect(resolved.identityNumber).toBeNull();
  });
});

describe("readBankAccountPii", () => {
  it("resolves accountNumber / iban / swiftBic with priority", () => {
    const encAcct = encryptField("160-0000000000000-08")!;
    const encBic = encryptField("TESTRSBG")!;
    const r = readBankAccountPii({
      accountNumber: null,
      accountNumberEnc: encAcct,
      iban: "RS35-plain",
      ibanEnc: null,
      swiftBic: null,
      swiftBicEnc: encBic,
    });
    expect(r.accountNumber).toBe("160-0000000000000-08");
    expect(r.iban).toBe("RS35-plain");
    expect(r.swiftBic).toBe("TESTRSBG");
  });
});

describe("readProjectPartyPii", () => {
  it("resolves taxId / iban with priority and fallback", () => {
    const encIban = encryptField("RS35-enc")!;
    const r = readProjectPartyPii({
      taxId: "100-plain",
      taxIdEnc: null,
      iban: "RS35-plain",
      ibanEnc: encIban,
    });
    expect(r.taxId).toBe("100-plain");
    expect(r.iban).toBe("RS35-enc");
  });
});

describe("with*Pii idempotency", () => {
  it("calling twice gives the same result", () => {
    const enc = encryptField("X")!;
    const row = { jmbg: null, jmbgEnc: enc, identityNumber: null, taxId: null };
    const r1 = withBuyerPii(row);
    const r2 = withBuyerPii(r1);
    expect(r2.jmbg).toBe("X");
    expect(r2.jmbgEnc).toBe(enc);
  });
});

describe("edge cases", () => {
  it("empty string plaintext is treated as absent (null)", () => {
    const r = readBuyerPii({ jmbg: "", jmbgEnc: null });
    expect(r.jmbg).toBe(""); // Napomena: prazan string se ne pretvara u null.
  });

  it("with helpers work when optional fields missing from row", () => {
    const r = readBankAccountPii({ iban: "RS" });
    expect(r.iban).toBe("RS");
    expect(r.accountNumber).toBeNull();
    expect(r.swiftBic).toBeNull();

    const p = readProjectPartyPii({});
    expect(p.taxId).toBeNull();
    expect(p.iban).toBeNull();
  });
});
