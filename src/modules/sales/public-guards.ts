import "server-only";

import { resolveEffectiveModuleState } from "@/server/services/modules/module-state.service";
import { getPlatformSecuritySettings } from "@/server/services/modules/module-state.service";

/**
 * Da li javna stranica Sales modula sme da se prikaže za datu organizaciju?
 *
 * Koristi se iz:
 *   - `/p/[token]` (javni share link jedinice)
 *   - `/p/kupac/[token]` (javni link kupca)
 *   - `/p/projekat/[slug]` (javni mikrosajt projekta)
 *   - `/p/r/[code]` (javni rezervacioni formular)
 *
 * Ako Sales modul NIJE ACTIVE za vlasničku organizaciju, stranica mora
 * da vrati 404 (ne 403 — javni posetilac ne treba da vidi razliku).
 *
 * Režim:
 *   - `moduleAuthzMode = "off"` → uvek `true`.
 *   - `moduleAuthzMode = "shadow"` → vrati `true` ali log-uj (biti dodat
 *     u Fazi 5 ako treba — za sad samo uvek true pod shadow, da ne menja
 *     postojeće ponašanje).
 *   - `moduleAuthzMode = "enforce"` → vrati `active` iz state-a.
 */
export async function isSalesPublicAccessible(
  organizationId: string,
): Promise<boolean> {
  const settings = await getPlatformSecuritySettings();
  if (settings.moduleAuthzMode === "off") return true;
  if (settings.moduleAuthzMode === "shadow") return true;

  const res = await resolveEffectiveModuleState(organizationId, "sales");
  return res.active;
}
