/**
 * Route coverage test (Faza 3).
 *
 * Svaka `route.ts` fajl u `src/app/**` mora:
 *   - da poziva `requirePermission(...)`, `requireSuperAdmin()`,
 *     `requirePlatformPermission(...)` ili `requireSessionAndOrg()`
 *     (poziv iz handler fajla, iz imported servisa računa se kao
 *     delegacija — ne bazira se samo na tome), ili
 *   - da bude eksplicitno u `PUBLIC_ROUTE_PATHS` listi u
 *     `src/server/permissions/public-routes.ts`, ili
 *   - da bude sistemska (verifyCronSecret, webhook secret).
 *
 * Nove rute koje nisu u listi i ne pozivaju require-funkciju moraju da
 * budu dodate eksplicitno u public-routes.ts (sa komentarom zašto) ili
 * da dobiju authz check — test čuva pravilo.
 */
import { describe, expect, it } from "vitest";
import type { Dirent } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { PUBLIC_ROUTE_PATHS } from "@/server/permissions/public-routes";

const APP_ROOT = join(process.cwd(), "src", "app");

const AUTH_MARKERS = [
  "requirePermission",
  "requireSuperAdmin",
  "requirePlatformPermission",
  "requireSessionAndOrg",
  "verifyCronSecret",
  "verifyWebhookSignature",
];

async function walk(dir: string, out: string[] = []): Promise<string[]> {
  let entries: Dirent[];
  try {
    entries = (await readdir(dir, { withFileTypes: true })) as unknown as Dirent[];
  } catch {
    return out;
  }
  for (const entry of entries) {
    const name = String(entry.name);
    const abs = join(dir, name);
    if (entry.isDirectory()) {
      await walk(abs, out);
    } else if (name === "route.ts" || name === "route.tsx") {
      out.push(abs);
    }
  }
  return out;
}

/** Pretvori absolutnu putanju u Next-ov route pattern (`/api/v1/foo/[id]`). */
function pathToRoute(abs: string): string {
  const rel = relative(APP_ROOT, abs).split(sep);
  rel.pop(); // ukloni route.ts
  // Ignoriši samo route grupe `(...)` za match sa javnom listom;
  // izuzetak: zadržavamo `(stanar)` jer je lista tamo navela punu putanju.
  const needsGroupPrefix = rel.length > 0 && rel[0] === "(stanar)";
  const cleaned = needsGroupPrefix
    ? rel
    : rel.filter((seg) => !(seg.startsWith("(") && seg.endsWith(")")));
  return "/" + cleaned.join("/");
}

function hasAuthMarker(source: string): boolean {
  return AUTH_MARKERS.some((m) => source.includes(m));
}

describe("route coverage", () => {
  it("svaka route.ts mora da ima authz ili da bude u public-routes allowlist", async () => {
    const files = await walk(APP_ROOT);
    const publicSet = new Set(PUBLIC_ROUTE_PATHS);
    const missing: Array<{ file: string; route: string }> = [];

    for (const file of files) {
      const route = pathToRoute(file);
      if (publicSet.has(route)) continue;
      const source = await readFile(file, "utf8");
      if (hasAuthMarker(source)) continue;

      missing.push({ file: relative(process.cwd(), file), route });
    }

    expect(
      missing,
      `Sledeće rute nemaju authz niti su u PUBLIC_ROUTE_PATHS:\n${missing
        .map((m) => `  ${m.file}  (route: ${m.route})`)
        .join("\n")}`,
    ).toEqual([]);
  });

  it("stavke u PUBLIC_ROUTE_PATHS zaista postoje kao route.ts", async () => {
    const files = await walk(APP_ROOT);
    const actualRoutes = new Set(files.map((f) => pathToRoute(f)));
    const unused = PUBLIC_ROUTE_PATHS.filter((route) => !actualRoutes.has(route));

    expect(
      unused,
      `Sledeće stavke u PUBLIC_ROUTE_PATHS ne odgovaraju nijednoj route.ts:\n${unused
        .map((r) => `  ${r}`)
        .join("\n")}`,
    ).toEqual([]);
  });
});
