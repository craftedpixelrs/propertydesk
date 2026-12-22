export function planAllowsWhiteLabel(
  planCode: string | null | undefined,
  features?: unknown,
): boolean {
  // Faza 9 — primarni izvor istine je `features.whiteLabel` na SaaSPlan-u.
  // Hardkodovani `growth`/`scale` kodovi ostaju kao legacy fallback da se
  // produkciono ponašanje ne promeni dok se seed-ovi ne ažuriraju
  // (plan.features.whiteLabel = true). Treba ukloniti u Fazi 12 kad su
  // svi planovi migrirani.
  if (features && typeof features === "object" && !Array.isArray(features)) {
    const flag = (features as Record<string, unknown>).whiteLabel;
    if (flag === true) return true;
    if (flag === false) {
      // Eksplicitno gašenje preko podataka — ignoriši legacy code check.
      return false;
    }
  }
  const code = (planCode ?? "").trim().toLowerCase();
  if (code === "growth" || code === "scale") return true;
  return false;
}

export function withLogoCacheBust(
  logoUrl: string | null | undefined,
  version?: Date | string | number | null,
): string | null {
  if (!logoUrl) return null;
  if (/^https?:\/\//i.test(logoUrl) && !logoUrl.includes("/organization-logo/")) {
    return logoUrl;
  }
  const stamp =
    version instanceof Date
      ? version.getTime()
      : typeof version === "number"
        ? version
        : typeof version === "string" && version
          ? Date.parse(version) || Date.now()
          : Date.now();
  return `${logoUrl}${logoUrl.includes("?") ? "&" : "?"}v=${stamp}`;
}
