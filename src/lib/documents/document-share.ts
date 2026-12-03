/** How long a non-permanent emailed document link keeps working. */
export const DOCUMENT_SHARE_TTL_MS = 24 * 60 * 60 * 1000;

export function documentShareExpiry(permanent: boolean, now = new Date()): Date | null {
  if (permanent) return null;
  return new Date(now.getTime() + DOCUMENT_SHARE_TTL_MS);
}

export function documentShareStatus(
  share: { expiresAt: Date | null; revokedAt: Date | null },
  now = new Date(),
): "active" | "expired" | "revoked" {
  if (share.revokedAt) return "revoked";
  if (share.expiresAt && share.expiresAt.getTime() <= now.getTime()) return "expired";
  return "active";
}
