// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";

import {
  _resetFieldEncryptionForTests,
  decryptField,
  encryptField,
  encryptSearchable,
  FIELD_CIPHERTEXT_PREFIX,
  FIELD_FINGERPRINT_PREFIX,
  generateKeys,
  maskField,
  normalizeForSearch,
  searchHash,
} from "./field-encryption";

afterEach(() => {
  _resetFieldEncryptionForTests();
});

describe("field-encryption", () => {
  describe("encryptField / decryptField", () => {
    it("round-trip preserves plaintext", () => {
      const plain = "1234567890123"; // JMBG-like
      const ct = encryptField(plain);
      expect(ct).toMatch(new RegExp(`^${FIELD_CIPHERTEXT_PREFIX}\\.`));
      expect(decryptField(ct)).toBe(plain);
    });

    it("produces different ciphertext for identical plaintext (fresh IV)", () => {
      const a = encryptField("example@propertydesk.app");
      const b = encryptField("example@propertydesk.app");
      expect(a).not.toBe(b);
      expect(decryptField(a)).toBe("example@propertydesk.app");
      expect(decryptField(b)).toBe("example@propertydesk.app");
    });

    it("null / undefined / empty -> null", () => {
      expect(encryptField(null)).toBeNull();
      expect(encryptField(undefined)).toBeNull();
      expect(encryptField("")).toBeNull();
      expect(decryptField(null)).toBeNull();
      expect(decryptField(undefined)).toBeNull();
      expect(decryptField("")).toBeNull();
    });

    it("throws on tampered tag", () => {
      const ct = encryptField("secret data");
      expect(ct).not.toBeNull();
      // Flip a bit in the tag component.
      const parts = ct!.split(".");
      const tag = Buffer.from(parts[2]!, "base64");
      tag.writeUInt8(tag.readUInt8(0) ^ 0xff, 0);
      parts[2] = tag.toString("base64");
      const tampered = parts.join(".");
      expect(() => decryptField(tampered)).toThrow();
    });

    it("throws on tampered ciphertext body", () => {
      const ct = encryptField("secret data");
      const parts = ct!.split(".");
      const bodyPart = parts[3]!;
      // Replace last char of ciphertext component.
      parts[3] = bodyPart.slice(0, -1) + (bodyPart.endsWith("A") ? "B" : "A");
      const tampered = parts.join(".");
      expect(() => decryptField(tampered)).toThrow();
    });

    it("throws on unknown version prefix", () => {
      expect(() => decryptField("v999.aaaa.bbbb.cccc")).toThrow(/version|parts/);
    });

    it("throws on malformed shape", () => {
      expect(() => decryptField("not-a-ciphertext")).toThrow(/version|parts/);
    });

    it("handles unicode + long values", () => {
      const plain = "Žarko Žnidaršič — ЙЦУКЕН 🏠 🔐 " + "x".repeat(2000);
      expect(decryptField(encryptField(plain))).toBe(plain);
    });
  });

  describe("searchHash / encryptSearchable", () => {
    it("same plaintext -> same hash (deterministic)", () => {
      const a = searchHash("1234567890123");
      const b = searchHash("1234567890123");
      expect(a).toBe(b);
      expect(a).toMatch(new RegExp(`^${FIELD_FINGERPRINT_PREFIX}\\.`));
    });

    it("different plaintext -> different hash", () => {
      const a = searchHash("1234567890123");
      const b = searchHash("1234567890124");
      expect(a).not.toBe(b);
    });

    it("normalises whitespace and case", () => {
      expect(searchHash("  Foo@Bar.COM  ")).toBe(searchHash("foo@bar.com"));
    });

    it("null / empty -> null", () => {
      expect(searchHash(null)).toBeNull();
      expect(searchHash(undefined)).toBeNull();
      expect(searchHash("")).toBeNull();
      expect(searchHash("   ")).toBeNull();
    });

    it("encryptSearchable produces both ciphertext and fingerprint", () => {
      const r = encryptSearchable("marko.markovic@example.com");
      expect(r.ciphertext).toMatch(new RegExp(`^${FIELD_CIPHERTEXT_PREFIX}\\.`));
      expect(r.fingerprint).toMatch(new RegExp(`^${FIELD_FINGERPRINT_PREFIX}\\.`));
      expect(decryptField(r.ciphertext)).toBe("marko.markovic@example.com");
    });

    it("encryptSearchable refuses already-encrypted input", () => {
      const first = encryptField("plain")!;
      expect(() => encryptSearchable(first)).toThrow(/already-encrypted/);
    });
  });

  describe("maskField", () => {
    it("never leaks ciphertext", () => {
      const ct = encryptField("secret")!;
      const masked = maskField(ct);
      expect(masked).not.toContain("v1.");
      expect(masked).not.toContain(ct.split(".")[1] ?? "");
      expect(masked.length).toBeGreaterThan(0);
    });

    it("empty / null -> empty string", () => {
      expect(maskField(null)).toBe("");
      expect(maskField(undefined)).toBe("");
      expect(maskField("")).toBe("");
    });
  });

  describe("normalizeForSearch", () => {
    it("lowercases and trims", () => {
      expect(normalizeForSearch("  Foo@Bar.COM  ")).toBe("foo@bar.com");
    });
  });

  describe("generateKeys", () => {
    it("produces two valid base64 32B keys", () => {
      const keys = generateKeys();
      expect(Buffer.from(keys.DATA_ENCRYPTION_KEY, "base64").length).toBe(32);
      expect(Buffer.from(keys.SEARCH_FINGERPRINT_KEY, "base64").length).toBe(32);
      // and they must differ (random)
      expect(keys.DATA_ENCRYPTION_KEY).not.toBe(keys.SEARCH_FINGERPRINT_KEY);
    });
  });
});
