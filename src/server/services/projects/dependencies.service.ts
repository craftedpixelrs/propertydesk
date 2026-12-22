import "server-only";

import type { ProjectStepDependencyKind } from "@prisma/client";

import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";

export interface AddDependencyArgs {
  organizationId: string;
  projectId: string;
  predecessorStepId: string;
  successorStepId: string;
  kind?: ProjectStepDependencyKind;
  lagDays?: number;
  createdByUserId?: string;
}

/**
 * Dodaje zavisnost između dva koraka ISTOG projekta. Odbija:
 *   - kada su predecessor i successor isti korak (self-loop),
 *   - kada bi dodavanje napravilo ciklus,
 *   - kada su koraci u različitim projektima,
 *   - kada već postoji zavisnost (unique index).
 */
export async function addStepDependency(args: AddDependencyArgs): Promise<string> {
  if (args.predecessorStepId === args.successorStepId) {
    throw DomainErrors.validation("Korak ne može da zavisi sam od sebe.");
  }

  const [pre, suc] = await Promise.all([
    prisma.projectStep.findUnique({
      where: { id: args.predecessorStepId },
      select: { projectId: true, organizationId: true },
    }),
    prisma.projectStep.findUnique({
      where: { id: args.successorStepId },
      select: { projectId: true, organizationId: true },
    }),
  ]);

  if (!pre || !suc) {
    throw DomainErrors.notFound("Korak");
  }
  if (pre.projectId !== args.projectId || suc.projectId !== args.projectId) {
    throw DomainErrors.validation("Zavisnost mora biti unutar istog projekta.");
  }
  if (
    pre.organizationId !== args.organizationId ||
    suc.organizationId !== args.organizationId
  ) {
    throw DomainErrors.forbidden("Korak ne pripada ovoj organizaciji.");
  }

  // Provera ciklusa: ako već postoji put od successor → predecessor,
  // nova zavisnost pravi ciklus.
  if (await wouldCreateCycle(args.projectId, args.predecessorStepId, args.successorStepId)) {
    throw DomainErrors.validation("Zavisnost bi napravila ciklus među koracima.");
  }

  const row = await prisma.projectStepDependency.create({
    data: {
      organizationId: args.organizationId,
      projectId: args.projectId,
      predecessorStepId: args.predecessorStepId,
      successorStepId: args.successorStepId,
      kind: args.kind ?? "FINISH_TO_START",
      lagDays: args.lagDays ?? 0,
      createdByUserId: args.createdByUserId ?? null,
    },
  });
  return row.id;
}

export async function removeStepDependency(args: {
  organizationId: string;
  dependencyId: string;
}): Promise<void> {
  const row = await prisma.projectStepDependency.findUnique({
    where: { id: args.dependencyId },
    select: { organizationId: true },
  });
  if (!row) return;
  if (row.organizationId !== args.organizationId) {
    throw DomainErrors.forbidden("Zavisnost ne pripada ovoj organizaciji.");
  }
  await prisma.projectStepDependency.delete({ where: { id: args.dependencyId } });
}

/**
 * Lista zavisnosti po projektu, sa pogodnim informacijama za UI.
 */
export async function listProjectDependencies(args: {
  organizationId: string;
  projectId: string;
}) {
  return prisma.projectStepDependency.findMany({
    where: {
      organizationId: args.organizationId,
      projectId: args.projectId,
    },
    include: {
      predecessorStep: { select: { id: true, name: true, templateKey: true } },
      successorStep: { select: { id: true, name: true, templateKey: true } },
    },
    orderBy: { createdAt: "asc" },
  });
}

/**
 * DFS kroz postojeće zavisnosti koja proverava da li bi nova grana
 * (pred → suc) stvorila ciklus. Vraća true ako već postoji put
 * suc → ... → pred.
 */
async function wouldCreateCycle(
  projectId: string,
  predecessorStepId: string,
  successorStepId: string,
): Promise<boolean> {
  const all = await prisma.projectStepDependency.findMany({
    where: { projectId },
    select: { predecessorStepId: true, successorStepId: true },
  });
  const graph = new Map<string, Set<string>>();
  for (const dep of all) {
    const set = graph.get(dep.predecessorStepId) ?? new Set();
    set.add(dep.successorStepId);
    graph.set(dep.predecessorStepId, set);
  }

  const visited = new Set<string>();
  const stack: string[] = [successorStepId];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;
    if (current === predecessorStepId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    const next = graph.get(current);
    if (next) {
      for (const n of next) {
        stack.push(n);
      }
    }
  }
  return false;
}
