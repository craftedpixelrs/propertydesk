/**
 * Backfill za Nivo 1 enkripciju polja.
 *
 * Za svaki Buyer / BillingBankAccount / ProjectParty zapis koji već
 * ima plaintext vrednost u `jmbg` / `identityNumber` / `taxId` /
 * `accountNumber` / `iban` / `swiftBic`, ali `*Enc` još nije postavljen,
 * popunjava `*Enc` (ciphertext) i `*Hash` (fingerprint) iz tih
 * plaintext vrednosti.
 *
 * Idempotentan:
 *   - Preskače svaki red gde je `*Enc` već postavljen.
 *   - Sigurno je pokrenuti više puta (ponovo pokretanje = no-op).
 *
 * Režim:
 *   --dry-run         ne upisuje ništa, samo loguje šta bi uradio.
 *   --batch-size=N    broj redova po iteraciji (default 100).
 *   --only=buyers|bank-accounts|project-parties  iz 3 tabele
 *                      obradi samo jednu.
 *
 * Primer poziva lokalno:
 *   pnpm backfill:encryption -- --dry-run
 *   pnpm backfill:encryption -- --batch-size=250
 *
 * Na VPS-u (demo DB):
 *   docker compose --env-file .env.demo run --rm --no-deps -T app-demo \
 *     node ./node_modules/tsx/dist/cli.mjs prisma/scripts/encrypt-pii-backfill.ts
 */

import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

import {
  bankAccountPiiPatch,
  buyerPiiPatch,
  projectPartyPiiPatch,
} from "../../src/server/security/pii-dual-write";

type OnlyFilter = "buyers" | "bank-accounts" | "project-parties" | null;

interface Args {
  dryRun: boolean;
  batchSize: number;
  only: OnlyFilter;
}

function parseArgs(argv: string[]): Args {
  let dryRun = false;
  let batchSize = 100;
  let only: OnlyFilter = null;
  for (const a of argv) {
    if (a === "--dry-run") dryRun = true;
    else if (a.startsWith("--batch-size=")) {
      const n = Number.parseInt(a.split("=")[1] ?? "", 10);
      if (!Number.isFinite(n) || n < 1 || n > 10000) {
        throw new Error(`Invalid --batch-size: ${a}`);
      }
      batchSize = n;
    } else if (a.startsWith("--only=")) {
      const v = a.split("=")[1] ?? "";
      if (v !== "buyers" && v !== "bank-accounts" && v !== "project-parties") {
        throw new Error(`Invalid --only (expected buyers|bank-accounts|project-parties): ${a}`);
      }
      only = v;
    }
  }
  return { dryRun, batchSize, only };
}

function connect(): PrismaClient {
  const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL missing");
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({ adapter });
}

/**
 * Zajednicka petlja kroz redove: `fetchPage` vraca paket, `handle` dobija
 * svaki red i donosi odluku (skip / update), `apply` upisuje izmenu.
 */
async function processTable<R extends { id: string }>(opts: {
  name: string;
  dryRun: boolean;
  batchSize: number;
  fetchPage(cursor: string | null, take: number): Promise<R[]>;
  rowHasBackfillTarget(row: R): boolean;
  buildPatch(row: R): Record<string, unknown>;
  apply(id: string, patch: Record<string, unknown>): Promise<void>;
}): Promise<void> {
  console.log(`\n==> ${opts.name}`);
  let cursor: string | null = null;
  let scanned = 0;
  let updated = 0;
  let skipped = 0;
  // Pagination preko ID cursor-a.
  for (;;) {
    const rows = await opts.fetchPage(cursor, opts.batchSize);
    if (rows.length === 0) break;
    for (const row of rows) {
      scanned += 1;
      if (!opts.rowHasBackfillTarget(row)) {
        skipped += 1;
        continue;
      }
      const patch = opts.buildPatch(row);
      if (Object.keys(patch).length === 0) {
        skipped += 1;
        continue;
      }
      if (opts.dryRun) {
        updated += 1;
        continue;
      }
      try {
        await opts.apply(row.id, patch);
        updated += 1;
      } catch (err) {
        console.warn(`  row ${row.id} FAILED:`, (err as Error).message);
      }
    }
    cursor = rows[rows.length - 1]?.id ?? null;
    console.log(
      `  progres: scanned=${scanned} ${opts.dryRun ? "would-update" : "updated"}=${updated} skipped=${skipped}`,
    );
    if (rows.length < opts.batchSize) break;
  }
  console.log(
    `== ${opts.name} done: scanned=${scanned} ${opts.dryRun ? "would-update" : "updated"}=${updated} skipped=${skipped}`,
  );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  console.log(
    `PII backfill — dryRun=${args.dryRun} batchSize=${args.batchSize} only=${args.only ?? "all"}`,
  );

  const prisma = connect();
  try {
    // ---------------- Buyers ----------------
    if (args.only == null || args.only === "buyers") {
      await processTable({
        name: "Buyer",
        dryRun: args.dryRun,
        batchSize: args.batchSize,
        fetchPage: async (cursor, take) =>
          prisma.buyer.findMany({
            where: cursor ? { id: { gt: cursor } } : undefined,
            orderBy: { id: "asc" },
            take,
            select: {
              id: true,
              jmbg: true,
              jmbgEnc: true,
              identityNumber: true,
              identityNumberEnc: true,
              taxId: true,
              taxIdEnc: true,
            },
          }),
        rowHasBackfillTarget: (r) =>
          Boolean(
            (r.jmbg && !r.jmbgEnc) ||
            (r.identityNumber && !r.identityNumberEnc) ||
            (r.taxId && !r.taxIdEnc),
          ),
        buildPatch: (r) => {
          const patch: Record<string, unknown> = {};
          // Samo polja gde postoji plaintext a nedostaje ciphertext.
          Object.assign(
            patch,
            buyerPiiPatch({
              jmbg: r.jmbg && !r.jmbgEnc ? r.jmbg : undefined,
              identityNumber:
                r.identityNumber && !r.identityNumberEnc ? r.identityNumber : undefined,
              taxId: r.taxId && !r.taxIdEnc ? r.taxId : undefined,
            }),
          );
          return patch;
        },
        apply: (id, patch) =>
          prisma.buyer.update({ where: { id }, data: patch }).then(() => undefined),
      });
    }

    // ---------------- BillingBankAccount ----------------
    if (args.only == null || args.only === "bank-accounts") {
      await processTable({
        name: "BillingBankAccount",
        dryRun: args.dryRun,
        batchSize: args.batchSize,
        fetchPage: async (cursor, take) =>
          prisma.billingBankAccount.findMany({
            where: cursor ? { id: { gt: cursor } } : undefined,
            orderBy: { id: "asc" },
            take,
            select: {
              id: true,
              accountNumber: true,
              accountNumberEnc: true,
              iban: true,
              ibanEnc: true,
              swiftBic: true,
              swiftBicEnc: true,
            },
          }),
        rowHasBackfillTarget: (r) =>
          Boolean(
            (r.accountNumber && !r.accountNumberEnc) ||
            (r.iban && !r.ibanEnc) ||
            (r.swiftBic && !r.swiftBicEnc),
          ),
        buildPatch: (r) => {
          const patch: Record<string, unknown> = {};
          Object.assign(
            patch,
            bankAccountPiiPatch({
              accountNumber: r.accountNumber && !r.accountNumberEnc ? r.accountNumber : undefined,
              iban: r.iban && !r.ibanEnc ? r.iban : undefined,
              swiftBic: r.swiftBic && !r.swiftBicEnc ? r.swiftBic : undefined,
            }),
          );
          return patch;
        },
        apply: (id, patch) =>
          prisma.billingBankAccount.update({ where: { id }, data: patch }).then(() => undefined),
      });
    }

    // ---------------- ProjectParty ----------------
    if (args.only == null || args.only === "project-parties") {
      await processTable({
        name: "ProjectParty",
        dryRun: args.dryRun,
        batchSize: args.batchSize,
        fetchPage: async (cursor, take) =>
          prisma.projectParty.findMany({
            where: cursor ? { id: { gt: cursor } } : undefined,
            orderBy: { id: "asc" },
            take,
            select: {
              id: true,
              taxId: true,
              taxIdEnc: true,
              iban: true,
              ibanEnc: true,
            },
          }),
        rowHasBackfillTarget: (r) => Boolean((r.taxId && !r.taxIdEnc) || (r.iban && !r.ibanEnc)),
        buildPatch: (r) => {
          const patch: Record<string, unknown> = {};
          Object.assign(
            patch,
            projectPartyPiiPatch({
              taxId: r.taxId && !r.taxIdEnc ? r.taxId : undefined,
              iban: r.iban && !r.ibanEnc ? r.iban : undefined,
            }),
          );
          return patch;
        },
        apply: (id, patch) =>
          prisma.projectParty.update({ where: { id }, data: patch }).then(() => undefined),
      });
    }

    console.log("\nDone.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
