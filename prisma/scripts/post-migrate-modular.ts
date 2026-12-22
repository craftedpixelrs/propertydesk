/**
 * Posle `prisma migrate deploy` na demo/staging: moduli, sistemski
 * šablon projekta i default finansijske kategorije.
 *
 * Idempotentno. Radi unutar produkcijskog image-a (samo `prisma/` +
 * Prisma Client, bez `src/`). Seed (`prisma/seed.ts`) ga zove na kraju;
 * može i ručno:
 *
 *   node ./node_modules/tsx/dist/cli.mjs prisma/scripts/post-migrate-modular.ts
 */

import { randomBytes } from "node:crypto";
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

type OrgType = "INVESTOR" | "AGENCY" | "MANAGER";
type ModuleId = "core" | "sales" | "projects" | "finance" | "manager";

const SYSTEM_TEMPLATE_KEY = "system-residential";

const PROJECT_PHASES: Array<{ key: string; order: number; steps: string[] }> = [
  { key: "phase-1", order: 1, steps: ["land"] },
  {
    key: "phase-2",
    order: 2,
    steps: ["location-conditions", "pgd", "building-permit", "pzi", "permit-report"],
  },
  {
    key: "phase-3",
    order: 3,
    steps: ["works", "sales", "address-parcels", "utilities", "etaziranje", "credit-docs"],
  },
  {
    key: "phase-4",
    order: 4,
    steps: [
      "energy-certificate",
      "final-contracts",
      "technical-acceptance",
      "manager-contract",
      "handover-minutes",
    ],
  },
  { key: "phase-5", order: 5, steps: ["use-permit", "clauses"] },
];

const PROJECT_STEPS: Array<{
  key: string;
  children?: Array<{ key: string }>;
  items?: string[];
}> = [
  {
    key: "land",
    children: [
      { key: "land.contracts" },
      { key: "land.payments" },
      { key: "land.mortgages" },
      { key: "land.taxes" },
      { key: "land.utilities-off" },
    ],
  },
  { key: "location-conditions", items: ["location-conditions.decision"] },
  { key: "pgd" },
  { key: "building-permit", items: ["building-permit.decision"] },
  { key: "pzi" },
  {
    key: "permit-report",
    children: [
      { key: "permit-report.insurance" },
      { key: "permit-report.contractors" },
      { key: "permit-report.site-utilities" },
      { key: "permit-report.road-occupation" },
      { key: "permit-report.supervision" },
    ],
  },
  { key: "works" },
  {
    key: "sales",
    children: [
      { key: "sales.commercial-plans" },
      { key: "sales.website" },
      { key: "sales.marketing" },
      { key: "sales.pre-contracts" },
    ],
  },
  { key: "address-parcels" },
  {
    key: "utilities",
    children: [
      { key: "utilities.eps" },
      { key: "utilities.gas" },
      { key: "utilities.water" },
      { key: "utilities.heating" },
    ],
  },
  { key: "etaziranje", items: ["etaziranje.elaborate"] },
  { key: "credit-docs" },
  { key: "energy-certificate", items: ["energy-certificate.document"] },
  { key: "final-contracts" },
  { key: "technical-acceptance", items: ["technical-acceptance.minutes"] },
  { key: "manager-contract" },
  { key: "handover-minutes" },
  { key: "use-permit", items: ["use-permit.decision"] },
  { key: "clauses" },
];

const EXPENSE_CATEGORIES = [
  { key: "land", label: "Zemljište", legacyEnum: "LAND", sortOrder: 10 },
  { key: "construction", label: "Građevinski radovi", legacyEnum: "CONSTRUCTION", sortOrder: 20 },
  { key: "permit", label: "Dozvole i takse", legacyEnum: "PERMIT", sortOrder: 30 },
  { key: "utility", label: "Komunalije i priključci", legacyEnum: "UTILITY", sortOrder: 40 },
  { key: "marketing", label: "Marketing i prodaja", legacyEnum: "MARKETING", sortOrder: 50 },
  { key: "professional", label: "Profesionalne usluge", legacyEnum: "PROFESSIONAL", sortOrder: 60 },
  { key: "tax", label: "Porezi", legacyEnum: "TAX", sortOrder: 70 },
  { key: "other", label: "Ostalo", legacyEnum: "OTHER", sortOrder: 80 },
];

const REVENUE_CATEGORIES = [
  { key: "sale", label: "Prodaja jedinica", sortOrder: 10 },
  { key: "subsidy", label: "Subvencije", sortOrder: 20 },
  { key: "misc", label: "Ostali prihodi", sortOrder: 30 },
];

function createId(): string {
  return randomBytes(16).toString("hex");
}

function modulesForType(type: OrgType | null): ModuleId[] {
  if (type === "INVESTOR") return ["core", "sales", "projects", "finance"];
  if (type === "AGENCY") return ["core", "sales"];
  if (type === "MANAGER") return ["core", "manager"];
  return ["core"];
}

function phaseKeyForTopLevel(topLevel: string): string {
  for (const phase of PROJECT_PHASES) {
    if (phase.steps.includes(topLevel)) return phase.key;
  }
  return "phase-3";
}

export async function runPostMigrateModular(prisma: PrismaClient): Promise<void> {
  await backfillOrganizationModules(prisma);
  await seedSystemProjectTemplate(prisma);
  await seedFinanceCategories(prisma);
}

async function backfillOrganizationModules(prisma: PrismaClient): Promise<void> {
  const orgs = await prisma.organization.findMany({
    orderBy: { id: "asc" },
    select: {
      id: true,
      name: true,
      profile: { select: { type: true } },
    },
  });

  let created = 0;
  let skipped = 0;

  for (const org of orgs) {
    const orgType = (org.profile?.type ?? null) as OrgType | null;
    const desired = modulesForType(orgType);
    const existingRows = await prisma.organizationModule.findMany({
      where: { organizationId: org.id, moduleId: { in: desired } },
      select: { moduleId: true },
    });
    const existing = new Set(existingRows.map((r) => r.moduleId));
    const toGrant = desired.filter((m) => !existing.has(m));
    skipped += desired.length - toGrant.length;
    if (toGrant.length === 0) continue;

    await prisma.$transaction(async (tx) => {
      for (const moduleId of toGrant) {
        await tx.organizationModule.create({
          data: {
            id: createId(),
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
            id: createId(),
            organizationId: org.id,
            moduleId,
            kind: "GRANDFATHERED",
            previousState: null,
            newState: "ACTIVE",
            reason: "Backfill Faza 2 — modul uveden kao grandfathered.",
            metadata: { orgType: orgType ?? null, script: "post-migrate-modular" },
          },
        });
        created += 1;
      }
    });
  }

  console.log(`[post-migrate] moduli: orgs=${orgs.length} created=${created} skipped=${skipped}`);
}

async function seedSystemProjectTemplate(prisma: PrismaClient): Promise<void> {
  const existing = await prisma.projectTemplate.findUnique({
    where: { systemKey: SYSTEM_TEMPLATE_KEY },
  });

  const template = existing
    ? await prisma.projectTemplate.update({
        where: { id: existing.id },
        data: {
          name: "Sistemski stambeni projekat",
          description:
            "Standardni tok od kupovine lokacije do klauzula kupcima (19 koraka, 5 faza). Osnova za nove projekte; svaki tenant može klonirati i prilagoditi.",
          isDefault: true,
        },
      })
    : await prisma.projectTemplate.create({
        data: {
          id: createId(),
          organizationId: null,
          kind: "SYSTEM",
          systemKey: SYSTEM_TEMPLATE_KEY,
          name: "Sistemski stambeni projekat",
          description:
            "Standardni tok od kupovine lokacije do klauzula kupcima (19 koraka, 5 faza). Osnova za nove projekte; svaki tenant može klonirati i prilagoditi.",
          isDefault: true,
        },
      });

  for (const phase of PROJECT_PHASES) {
    await prisma.projectTemplatePhase.upsert({
      where: { templateId_key: { templateId: template.id, key: phase.key } },
      update: { name: phase.key, sortOrder: phase.order, gated: true },
      create: {
        id: createId(),
        templateId: template.id,
        key: phase.key,
        name: phase.key,
        sortOrder: phase.order,
        gated: true,
      },
    });
  }

  const phaseRows = await prisma.projectTemplatePhase.findMany({
    where: { templateId: template.id },
  });
  const phaseIdByKey = new Map(phaseRows.map((p) => [p.key, p.id]));

  let steps = 0;
  let items = 0;

  async function upsertStep(
    node: { key: string; children?: Array<{ key: string }>; items?: string[] },
    parentKey: string | null,
    sortOrder: number,
  ): Promise<void> {
    const topLevel = parentKey ?? node.key;
    const phaseKey = phaseKeyForTopLevel(
      topLevel.includes(".") ? (topLevel.split(".")[0] ?? topLevel) : topLevel,
    );
    const phaseId = phaseIdByKey.get(phaseKey) ?? null;

    const stepRow = await prisma.projectTemplateStep.upsert({
      where: { templateId_key: { templateId: template.id, key: node.key } },
      update: { phaseId, name: node.key, parentKey, sortOrder },
      create: {
        id: createId(),
        templateId: template.id,
        phaseId,
        key: node.key,
        name: node.key,
        parentKey,
        sortOrder,
      },
    });
    steps += 1;

    if (node.items && node.items.length > 0) {
      let itemOrder = 0;
      for (const itemKey of node.items) {
        await prisma.projectTemplateItem.upsert({
          where: { stepId_key: { stepId: stepRow.id, key: itemKey } },
          update: { label: itemKey, sortOrder: itemOrder, isRequired: true },
          create: {
            id: createId(),
            stepId: stepRow.id,
            key: itemKey,
            label: itemKey,
            sortOrder: itemOrder,
            isRequired: true,
          },
        });
        itemOrder += 1;
        items += 1;
      }
    }

    if (node.children) {
      let childOrder = 0;
      for (const child of node.children) {
        await upsertStep(child, node.key, childOrder);
        childOrder += 1;
      }
    }
  }

  let topOrder = 0;
  for (const node of PROJECT_STEPS) {
    await upsertStep(node, null, topOrder);
    topOrder += 1;
  }

  console.log(
    `[post-migrate] sistemski šablon ${existing ? "ažuriran" : "kreiran"}: steps=${steps} items=${items}`,
  );
}

async function seedFinanceCategories(prisma: PrismaClient): Promise<void> {
  const investors = await prisma.organization.findMany({
    where: { profile: { type: "INVESTOR" } },
    select: { id: true },
  });

  let upserts = 0;
  for (const org of investors) {
    for (const cat of EXPENSE_CATEGORIES) {
      await prisma.financeCategory.upsert({
        where: {
          organizationId_kind_key: {
            organizationId: org.id,
            kind: "EXPENSE",
            key: cat.key,
          },
        },
        update: {},
        create: {
          id: createId(),
          organizationId: org.id,
          kind: "EXPENSE",
          key: cat.key,
          label: cat.label,
          legacyEnum: cat.legacyEnum,
          sortOrder: cat.sortOrder,
        },
      });
      upserts += 1;
    }
    for (const cat of REVENUE_CATEGORIES) {
      await prisma.financeCategory.upsert({
        where: {
          organizationId_kind_key: {
            organizationId: org.id,
            kind: "REVENUE",
            key: cat.key,
          },
        },
        update: {},
        create: {
          id: createId(),
          organizationId: org.id,
          kind: "REVENUE",
          key: cat.key,
          label: cat.label,
          sortOrder: cat.sortOrder,
        },
      });
      upserts += 1;
    }
  }

  console.log(`[post-migrate] finansijske kategorije: orgs=${investors.length} upserts=${upserts}`);
}

async function main(): Promise<void> {
  const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL nije postavljen.");
  }
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }),
    log: ["warn", "error"],
  });
  try {
    await runPostMigrateModular(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

const invoked = process.argv[1] ?? "";
if (invoked.includes("post-migrate-modular")) {
  main().catch((err) => {
    console.error("[post-migrate] GREŠKA:", err);
    process.exit(1);
  });
}
