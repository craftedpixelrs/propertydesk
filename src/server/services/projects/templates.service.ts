import "server-only";

import type { Prisma, PrismaClient } from "@prisma/client";

import { prisma } from "@/server/db/prisma";
import {
  PROJECT_PHASE_TEMPLATE,
  PROJECT_STEP_TEMPLATE,
  type ProjectStepTemplate,
  type ProjectPhaseKey,
} from "@/lib/projects/process-template";

/**
 * Sistemski ("system") šablon se čuva globalno (bez organizationId).
 * Stabilna šifra garantuje da ga možemo pronaći i ažurirati bez
 * kreiranja duplikata pri svakom pokretanju seeda.
 */
export const SYSTEM_TEMPLATE_KEY = "system-residential";

type TxLike = Prisma.TransactionClient | PrismaClient;

interface Options {
  tx?: TxLike;
}

function db(opts?: Options): TxLike {
  return opts?.tx ?? prisma;
}

function phaseKeyForTopLevel(key: string): ProjectPhaseKey {
  for (const phase of PROJECT_PHASE_TEMPLATE) {
    if (phase.steps.includes(key)) return phase.key;
  }
  return "phase-3";
}

/**
 * Seed-uje ili ažurira sistemski šablon iz postojećih konstanti u
 * `src/lib/projects/process-template.ts`. Idempotentno — ponovno
 * pokretanje ne pravi duplikate i ne menja vrednosti koje šablon već
 * ima tačno onakve kakve se očekuju.
 *
 * Napomena: ne menja korisnički modifikovane šablone (`kind = ORG`).
 */
export async function seedSystemProjectTemplate(opts?: Options): Promise<{
  templateId: string;
  created: boolean;
  phases: number;
  steps: number;
  items: number;
}> {
  const client = db(opts);

  const existing = await client.projectTemplate.findUnique({
    where: { systemKey: SYSTEM_TEMPLATE_KEY },
  });

  const template = existing
    ? await client.projectTemplate.update({
        where: { id: existing.id },
        data: {
          name: "Sistemski stambeni projekat",
          description:
            "Standardni tok od kupovine lokacije do klauzula kupcima (19 koraka, 5 faza). Osnova za nove projekte; svaki tenant može klonirati i prilagoditi.",
          isDefault: true,
        },
      })
    : await client.projectTemplate.create({
        data: {
          organizationId: null,
          kind: "SYSTEM",
          systemKey: SYSTEM_TEMPLATE_KEY,
          name: "Sistemski stambeni projekat",
          description:
            "Standardni tok od kupovine lokacije do klauzula kupcima (19 koraka, 5 faza). Osnova za nove projekte; svaki tenant može klonirati i prilagoditi.",
          isDefault: true,
        },
      });

  // Phases — upsert po (templateId, key).
  for (const phase of PROJECT_PHASE_TEMPLATE) {
    await client.projectTemplatePhase.upsert({
      where: { templateId_key: { templateId: template.id, key: phase.key } },
      update: {
        name: phase.key,
        sortOrder: phase.order,
        gated: true,
      },
      create: {
        templateId: template.id,
        key: phase.key,
        name: phase.key,
        sortOrder: phase.order,
        gated: true,
      },
    });
  }

  const phaseRows = await client.projectTemplatePhase.findMany({
    where: { templateId: template.id },
  });
  const phaseIdByKey = new Map(phaseRows.map((p) => [p.key, p.id]));

  // Steps — iteriramo flattened listu, pamtimo order.
  let stepsCount = 0;
  let itemsCount = 0;

  async function upsertStep(
    node: ProjectStepTemplate,
    parentKey: string | null,
    sortOrder: number,
  ): Promise<void> {
    const topLevel = parentKey ?? node.key;
    const phaseKey = phaseKeyForTopLevel(
      topLevel.includes(".") ? (topLevel.split(".")[0] ?? topLevel) : topLevel,
    );
    const phaseId = phaseIdByKey.get(phaseKey) ?? null;

    await client.projectTemplateStep.upsert({
      where: { templateId_key: { templateId: template.id, key: node.key } },
      update: {
        phaseId,
        name: node.key,
        parentKey,
        sortOrder,
      },
      create: {
        templateId: template.id,
        phaseId,
        key: node.key,
        name: node.key,
        parentKey,
        sortOrder,
      },
    });
    stepsCount += 1;

    // Items — čiste stavke; upsert.
    const stepRow = await client.projectTemplateStep.findUnique({
      where: { templateId_key: { templateId: template.id, key: node.key } },
    });
    if (stepRow && node.items && node.items.length > 0) {
      let itemOrder = 0;
      for (const itemKey of node.items) {
        await client.projectTemplateItem.upsert({
          where: { stepId_key: { stepId: stepRow.id, key: itemKey } },
          update: {
            label: itemKey,
            sortOrder: itemOrder,
            isRequired: true,
          },
          create: {
            stepId: stepRow.id,
            key: itemKey,
            label: itemKey,
            sortOrder: itemOrder,
            isRequired: true,
          },
        });
        itemOrder += 1;
        itemsCount += 1;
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
  for (const node of PROJECT_STEP_TEMPLATE) {
    await upsertStep(node, null, topOrder);
    topOrder += 1;
  }

  return {
    templateId: template.id,
    created: existing == null,
    phases: PROJECT_PHASE_TEMPLATE.length,
    steps: stepsCount,
    items: itemsCount,
  };
}

/**
 * Lista šablona dostupnih organizaciji — svi njeni + sistemski.
 */
export async function listTemplatesForOrganization(
  organizationId: string,
  opts?: Options,
): Promise<
  Array<{
    id: string;
    kind: "SYSTEM" | "ORG";
    name: string;
    description: string | null;
    isDefault: boolean;
    phaseCount: number;
    stepCount: number;
  }>
> {
  const rows = await db(opts).projectTemplate.findMany({
    where: {
      archivedAt: null,
      OR: [{ kind: "SYSTEM" }, { organizationId }],
    },
    include: {
      _count: { select: { phases: true, steps: true } },
    },
    orderBy: [{ kind: "asc" }, { name: "asc" }],
  });
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    name: row.name,
    description: row.description,
    isDefault: row.isDefault,
    phaseCount: row._count.phases,
    stepCount: row._count.steps,
  }));
}

/**
 * Napravi organizacijski klon sistemskog šablona. Kopira sve faze,
 * korake i stavke. Nikad ne menja original.
 */
export async function cloneSystemTemplateToOrganization(args: {
  organizationId: string;
  name?: string;
  createdByUserId?: string;
  systemKey?: string;
}): Promise<string> {
  const source = await prisma.projectTemplate.findUnique({
    where: { systemKey: args.systemKey ?? SYSTEM_TEMPLATE_KEY },
    include: {
      phases: true,
      steps: { include: { items: true } },
    },
  });
  if (!source) {
    throw new Error("Sistemski šablon nije pronađen. Pokrenite seed skriptu.");
  }

  return prisma.$transaction(async (tx) => {
    const clone = await tx.projectTemplate.create({
      data: {
        organizationId: args.organizationId,
        kind: "ORG",
        name: args.name ?? `${source.name} (kopija)`,
        description: source.description,
        completionThreshold: source.completionThreshold,
        createdByUserId: args.createdByUserId ?? null,
        isDefault: false,
      },
    });

    const phaseIdMap = new Map<string, string>();
    for (const phase of source.phases) {
      const row = await tx.projectTemplatePhase.create({
        data: {
          templateId: clone.id,
          key: phase.key,
          name: phase.name,
          sortOrder: phase.sortOrder,
          gated: phase.gated,
        },
      });
      phaseIdMap.set(phase.id, row.id);
    }

    for (const step of source.steps) {
      const newStep = await tx.projectTemplateStep.create({
        data: {
          templateId: clone.id,
          phaseId: step.phaseId ? (phaseIdMap.get(step.phaseId) ?? null) : null,
          key: step.key,
          name: step.name,
          description: step.description,
          parentKey: step.parentKey,
          sortOrder: step.sortOrder,
          perBuilding: step.perBuilding,
        },
      });
      if (step.items.length > 0) {
        await tx.projectTemplateItem.createMany({
          data: step.items.map((item) => ({
            stepId: newStep.id,
            key: item.key,
            label: item.label,
            sortOrder: item.sortOrder,
            isRequired: item.isRequired,
          })),
        });
      }
    }

    return clone.id;
  });
}
