/**
 * Module boundary tests.
 *
 * Ovaj test čuva pravilo da jedan modul ne importuje direktno iz drugog
 * modula. Dozvoljeno je samo:
 *   - `@/modules/core/**` može se importovati iz svakog modula (osnovni sloj).
 *   - `@/modules/registry/**` može se importovati iz svakog modula.
 *   - `@/modules/types` može se importovati iz svakog modula.
 *   - `@/modules/contracts/**` (Faza 8) može se importovati iz svakog modula.
 *
 * Komercijalni moduli NE smeju direktno importovati jedan drugog. Ugovore
 * između modula zovu kroz `@/modules/contracts/...` (uvode se u Fazi 8).
 *
 * Pravilo radi kao vitest test jer ESLint konfiguracija ne prolazi kroz
 * TypeScript fajlove (vidi `eslint.config.mjs` — TS7 nekompatibilnost).
 * Razlog zasebnog `*.boundaries.test.ts`: lako ga je privremeno skipovati
 * `.only`-jem kad se namerno refaktoriše struktura modula.
 */
import { describe, expect, it } from "vitest";
import type { Dirent } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";

const ROOT = join(process.cwd(), "src", "modules");

const COMMERCIAL_MODULES = new Set(["sales", "projects", "finance", "manager"]);

const ALLOWED_INTERNAL_PREFIXES = [
  "@/modules/core/",
  "@/modules/registry/",
  "@/modules/types",
  "@/modules/contracts/",
];

async function walkFiles(dir: string, out: string[] = []): Promise<string[]> {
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
      await walkFiles(abs, out);
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) {
      out.push(abs);
    }
  }
  return out;
}

function detectImports(source: string): string[] {
  // Jednostavan regex — dovoljan za statične importe koje koristimo.
  const matches: string[] = [];
  const re = /\bfrom\s+["']([^"']+)["']/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) {
    if (m[1]) matches.push(m[1]);
  }
  return matches;
}

function isAllowedInternal(imp: string): boolean {
  if (!imp.startsWith("@/modules/")) return true;
  return ALLOWED_INTERNAL_PREFIXES.some((p) => imp === p || imp.startsWith(p));
}

function moduleOf(abs: string): string | null {
  const rel = relative(ROOT, abs).replace(/\\/g, "/");
  const first = rel.split("/")[0];
  if (!first) return null;
  return first;
}

describe("module boundaries", () => {
  it("komercijalni moduli ne importuju direktno jedan drugog", async () => {
    const files = await walkFiles(ROOT);
    const violations: Array<{ file: string; imp: string }> = [];

    for (const file of files) {
      const mod = moduleOf(file);
      if (!mod || !COMMERCIAL_MODULES.has(mod)) continue;

      const source = await readFile(file, "utf8");
      const imports = detectImports(source);
      for (const imp of imports) {
        if (!imp.startsWith("@/modules/")) continue;
        if (isAllowedInternal(imp)) continue;

        // Dozvoli self-imports (`@/modules/<mod>/...` iz istog modula).
        if (imp.startsWith(`@/modules/${mod}/`)) continue;

        violations.push({ file: relative(process.cwd(), file), imp });
      }
    }

    expect(
      violations,
      `Cross-module import nije dozvoljen (koristi @/modules/contracts ili @/modules/core):\n${violations
        .map((v) => `  ${v.file} -> ${v.imp}`)
        .join("\n")}`,
    ).toEqual([]);
  });
});
