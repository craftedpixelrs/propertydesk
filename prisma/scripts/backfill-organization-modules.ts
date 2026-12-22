/**
 * Backfill za Fazu 2 — upiši grandfathered OrganizationModule redove
 * za svaku postojeću organizaciju.
 *
 * Pravila:
 *   - INVESTOR → core (ACTIVE), sales (ACTIVE, grandfathered),
 *                projects (ACTIVE, grandfathered), finance (ACTIVE, grandfathered).
 *   - AGENCY   → core (ACTIVE), sales (ACTIVE, grandfathered).
 *   - MANAGER  → core (ACTIVE), manager (ACTIVE, grandfathered).
 *   - Nepoznat tip (null) → samo core.
 *
 * Idempotentno:
 *   - preskače svaki red (organizationId, moduleId) koji već postoji.
 *   - Sigurno je pokrenuti više puta.
 *   - Dvostruko pokretanje nikad ne vraća modul iz INACTIVE u ACTIVE
 *     (ako je operater u međuvremenu ugasio modul, taj modul se neće
 *     reaktivirati).
 *
 * Režim:
 *   --dry-run         ne upisuje ništa, samo loguje šta bi uradio.
 *   --batch-size=N    broj organizacija po iteraciji (default 100).
 *   --only=<orgId>    obradi samo jednu organizaciju (za sanity check).
 *
 * Preporučeno lokalno pokretanje (Docker Postgres):
 *   $env:DATABASE_URL="postgresql://pd:pd@localhost:55432/propertydesk"
 *   $env:DIRECT_URL=$env:DATABASE_URL
 *   pnpm tsx prisma/scripts/backfill-organization-modules.ts --dry-run
 *
 * Za staging / probu produkcije (posle backup verify):
 *   docker compose --env-file .env.staging run --rm --no-deps -T app-staging \
 *     node ./node_modules/tsx/dist/cli.mjs \
 *     prisma/scripts/backfill-organization-modules.ts --dry-run
 *
 * NIKAD se ne pokreće direktno nad produkcionom bazom bez odobrenja.
 */

import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

type OrgType = "INVESTOR" | "AGENCY" | "MANAGER";
type ModuleId = "core" | "sales" | "projects" | "finance" | "manager";

interface GrantPlan {
  organizationId: string;
  organizationName: string;
  organizationType: OrgType | null;
  modulesToGrant: ModuleId[];
  modulesAlreadyPresent: ModuleId[];
}

interface Args {
  dryRun: boolean;
  batchSize: number;
  only: string | null;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { dryRun: false, batchSize: 100, only: null };
  for (const raw of argv.slice(2)) {
    if (raw === "--dry-run") args.dryRun = true;
    else if (raw.startsWith("--batch-size=")) {
      const n = Number.parseInt(raw.slice("--batch-size=".length), 10);
      if (Number.isFinite(n) && n > 0) args.batchSize = n;
    } else if (raw.startsWith("--only=")) {
      args.only = raw.slice("--only=".length);
    } else {
      console.warn(`[backfill] nepoznat argument: ${raw}`);
    }
  }
  return args;
}

function modulesForType(type: OrgType | null): ModuleId[] {
  if (type === "INVESTOR") return ["core", "sales", "projects", "finance"];
  if (type === "AGENCY") return ["core", "sales"];
  if (type === "MANAGER") return ["core", "manager"];
  return ["core"];
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv);

  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL nije postavljen.");
  }
  if (args.dryRun) {
    console.log("[backfill] DRY-RUN — ništa neće biti upisano.");
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }),
    log: ["warn", "error"],
  });

  try {
    const where = args.only ? { id: args.only } : {};

    const totalOrgs = await prisma.organization.count({ where });
    console.log(`[backfill] Organizacija za obradu: ${totalOrgs}`);

    let processed = 0;
    let created = 0;
    let skipped = 0;
    const plans: GrantPlan[] = [];

    let cursor: string | undefined = undefined;
    while (true) {
      const batch: Array<{
        id: string;
        name: string;
        profile: { type: string | null } | null;
      }> = await prisma.organization.findMany({
        where,
        orderBy: { id: "asc" },
        take: args.batchSize,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: {
          id: true,
          name: true,
          profile: { select: { type: true } },
        },
      });
      if (batch.length === 0) break;

      for (const org of batch) {
        processed++;
        const orgType = (org.profile?.type ?? null) as OrgType | null;
        const desired = modulesForType(orgType);

        const existingRows = await prisma.organizationModule.findMany({
          where: { organizationId: org.id, moduleId: { in: desired } },
          select: { moduleId: true },
        });
        const existing = new Set(existingRows.map((r) => r.moduleId));
        const toGrant = desired.filter((m) => !existing.has(m));

        plans.push({
          organizationId: org.id,
          organizationName: org.name,
          organizationType: orgType,
          modulesToGrant: toGrant,
          modulesAlreadyPresent: desired.filter((m) => existing.has(m)),
        });

        if (toGrant.length === 0) {
          skipped += desired.length;
          continue;
        }

        if (!args.dryRun) {
          await prisma.$transaction(async (tx) => {
            for (const moduleId of toGrant) {
              await tx.organizationModule.create({
                data: {
                  organizationId: org.id,
                  moduleId,
                  state: "ACTIVE",
                  grandfathered: true,
                  activatedAt: new Date(),
                  notes: "backfill:faza-2:grandfathered",
                },
              });
              await tx.organizationModuleEvent.create({
                data: {
                  organizationId: org.id,
                  moduleId,
                  kind: "GRANDFATHERED",
                  previousState: null,
                  newState: "ACTIVE",
                  reason: "Backfill Faza 2 — modul uveden kao grandfathered.",
                  metadata: { orgType: orgType ?? null, script: "backfill-organization-modules" },
                },
              });
              created++;
            }
          });
        } else {
          created += toGrant.length;
        }
      }

      cursor = batch[batch.length - 1]!.id;
      if (batch.length < args.batchSize) break;
    }

    console.log("");
    console.log("[backfill] Rezime:");
    console.log(`  Organizacija obrađeno: ${processed}`);
    console.log(`  Novih (grandfathered) redova: ${created}`);
    console.log(`  Preskočeno (već postoji): ${skipped}`);
    if (args.dryRun) {
      console.log("");
      console.log("[backfill] DRY-RUN izveštaj (prvih 20 planova):");
      for (const plan of plans.slice(0, 20)) {
        const grant = plan.modulesToGrant.join(", ") || "(ništa novo)";
        const have = plan.modulesAlreadyPresent.join(", ") || "(ništa od ranije)";
        console.log(
          `  ${plan.organizationId} [${plan.organizationType ?? "null"}] ${plan.organizationName}`,
        );
        console.log(`    + ${grant}`);
        console.log(`    • postoji: ${have}`);
      }
      if (plans.length > 20) {
        console.log(`  ... još ${plans.length - 20} organizacija`);
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("[backfill] GREŠKA:", err);
  process.exit(1);
});
