import { describe, expect, it } from "vitest";

import { DOCUMENT_SHARE_TTL_MS, documentShareExpiry, documentShareStatus } from "./document-share";

describe("document share lifetime", () => {
  const now = new Date("2026-12-03T18:00:00.000Z");

  it("expires a normal link after 24 hours", () => {
    const expiresAt = documentShareExpiry(false, now);
    expect(expiresAt?.getTime()).toBe(now.getTime() + DOCUMENT_SHARE_TTL_MS);
    expect(documentShareStatus({ expiresAt, revokedAt: null }, now)).toBe("active");
    expect(
      documentShareStatus(
        { expiresAt, revokedAt: null },
        new Date(now.getTime() + DOCUMENT_SHARE_TTL_MS),
      ),
    ).toBe("expired");
  });

  it("keeps a permanent link until it is withdrawn", () => {
    expect(documentShareExpiry(true, now)).toBeNull();
    expect(documentShareStatus({ expiresAt: null, revokedAt: null }, now)).toBe("active");
    expect(
      documentShareStatus(
        { expiresAt: null, revokedAt: new Date("2026-12-04T00:00:00.000Z") },
        now,
      ),
    ).toBe("revoked");
  });
});
