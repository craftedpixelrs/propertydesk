// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";

import { _resetFieldEncryptionForTests } from "./field-encryption";
import { envelopeDecrypt, envelopeEncrypt, looksLikeEnvelopeV1 } from "./envelope";

afterEach(() => {
  _resetFieldEncryptionForTests();
});

describe("envelope encryption", () => {
  it("round-trip preserves file bytes", () => {
    const original = Buffer.from("PDF-FAKE-BYTES\n%PDF-1.4 ...");
    const { ciphertext, encryptedDek, plaintextSize } = envelopeEncrypt(original);

    expect(plaintextSize).toBe(original.byteLength);
    expect(ciphertext.byteLength).toBeGreaterThan(original.byteLength); // header+iv+tag added
    expect(looksLikeEnvelopeV1(ciphertext)).toBe(true);
    expect(encryptedDek).toMatch(/^v1\./);

    const roundTrip = envelopeDecrypt(ciphertext, encryptedDek);
    expect(roundTrip.equals(original)).toBe(true);
  });

  it("different ciphertext for identical input (fresh DEK + IV)", () => {
    const body = Buffer.from("same content");
    const a = envelopeEncrypt(body);
    const b = envelopeEncrypt(body);
    expect(a.ciphertext.equals(b.ciphertext)).toBe(false);
    expect(a.encryptedDek).not.toBe(b.encryptedDek);
  });

  it("works on large payloads (1 MB)", () => {
    const big = Buffer.alloc(1024 * 1024);
    for (let i = 0; i < big.length; i++) big[i] = i % 256;
    const r = envelopeEncrypt(big);
    const out = envelopeDecrypt(r.ciphertext, r.encryptedDek);
    expect(out.length).toBe(big.length);
    expect(out.equals(big)).toBe(true);
  });

  it("works on empty payload", () => {
    const empty = Buffer.alloc(0);
    const r = envelopeEncrypt(empty);
    const out = envelopeDecrypt(r.ciphertext, r.encryptedDek);
    expect(out.length).toBe(0);
  });

  it("detects tampered ciphertext body (GCM auth failure)", () => {
    const r = envelopeEncrypt(Buffer.from("secret"));
    const tampered = Buffer.from(r.ciphertext);
    // Flip the last byte of the data.
    const idx = tampered.length - 1;
    tampered.writeUInt8(tampered.readUInt8(idx) ^ 0xff, idx);
    expect(() => envelopeDecrypt(tampered, r.encryptedDek)).toThrow();
  });

  it("detects tampered GCM tag", () => {
    const r = envelopeEncrypt(Buffer.from("secret"));
    const tampered = Buffer.from(r.ciphertext);
    // Tag sits at offsets 1..1+16 (header 1B + iv 12B is offset 13+).
    // Flip a byte inside the tag.
    const tagStart = 1 + 12;
    tampered.writeUInt8(tampered.readUInt8(tagStart) ^ 0xaa, tagStart);
    expect(() => envelopeDecrypt(tampered, r.encryptedDek)).toThrow();
  });

  it("rejects wrong encryptedDek", () => {
    const a = envelopeEncrypt(Buffer.from("alpha"));
    const b = envelopeEncrypt(Buffer.from("beta"));
    // Swapping DEKs must fail (both GCM-tag check and DEK unwrap could
    // trip; either is fine, important thing is: throws).
    expect(() => envelopeDecrypt(a.ciphertext, b.encryptedDek)).toThrow();
  });

  it("rejects unknown envelope version header", () => {
    const r = envelopeEncrypt(Buffer.from("x"));
    const tampered = Buffer.from(r.ciphertext);
    tampered[0] = 0x02; // unknown version
    expect(() => envelopeDecrypt(tampered, r.encryptedDek)).toThrow(/version/);
  });

  it("rejects ciphertext that is too short", () => {
    expect(() => envelopeDecrypt(Buffer.alloc(4), "v1.aaaa.bbbb.cccc")).toThrow(/too short/);
  });

  describe("looksLikeEnvelopeV1", () => {
    it("recognises a freshly encrypted buffer", () => {
      const r = envelopeEncrypt(Buffer.from("hello"));
      expect(looksLikeEnvelopeV1(r.ciphertext)).toBe(true);
    });

    it("rejects legacy (plain) buffers", () => {
      // A PDF starts with %PDF- (0x25 0x50 ...) — not 0x01.
      expect(looksLikeEnvelopeV1(Buffer.from("%PDF-1.4"))).toBe(false);
    });

    it("rejects too-short buffers", () => {
      expect(looksLikeEnvelopeV1(Buffer.alloc(5))).toBe(false);
    });
  });
});
