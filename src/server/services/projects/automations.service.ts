import "server-only";

import type { Prisma, ProjectAutomationAction, ProjectAutomationTrigger } from "@prisma/client";

import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";
import { logger } from "@/server/logger";

export interface CreateAutomationArgs {
  organizationId: string;
  projectId?: string;
  name: string;
  trigger: ProjectAutomationTrigger;
  action: ProjectAutomationAction;
  triggerParams?: Prisma.InputJsonValue;
  actionParams?: Prisma.InputJsonValue;
  createdByUserId?: string;
}

export async function createAutomationRule(args: CreateAutomationArgs): Promise<string> {
  const row = await prisma.projectAutomationRule.create({
    data: {
      organizationId: args.organizationId,
      projectId: args.projectId ?? null,
      name: args.name,
      trigger: args.trigger,
      action: args.action,
      triggerParams: args.triggerParams ?? {},
      actionParams: args.actionParams ?? {},
      createdByUserId: args.createdByUserId ?? null,
    },
  });
  return row.id;
}

export async function toggleAutomationRule(args: {
  organizationId: string;
  ruleId: string;
  enabled: boolean;
}): Promise<void> {
  const row = await prisma.projectAutomationRule.findUnique({
    where: { id: args.ruleId },
    select: { organizationId: true },
  });
  if (!row) return;
  if (row.organizationId !== args.organizationId) {
    throw DomainErrors.forbidden("Pravilo ne pripada ovoj organizaciji.");
  }
  await prisma.projectAutomationRule.update({
    where: { id: args.ruleId },
    data: { enabled: args.enabled },
  });
}

export async function listAutomationRules(args: {
  organizationId: string;
  projectId?: string | null;
}) {
  return prisma.projectAutomationRule.findMany({
    where: {
      organizationId: args.organizationId,
      ...(args.projectId !== undefined
        ? { OR: [{ projectId: args.projectId }, { projectId: null }] }
        : {}),
    },
    orderBy: [{ enabled: "desc" }, { createdAt: "desc" }],
  });
}

/**
 * Pronalazi pravila koja se primenjuju na dati trigger i log-uje ih.
 * NAPOMENA: trenutna implementacija samo evidentira — stvarno izvršavanje
 * akcija (CREATE_TASK, SEND_WEBHOOK, ...) ide kroz Faza 8 outbox, posle
 * dostupne infrastrukture za idempotentnost i retry. Ovo služi kao
 * instrument i omogućava UI-u da prikaže "bi bilo pokrenuto".
 */
export async function evaluateTrigger(args: {
  organizationId: string;
  trigger: ProjectAutomationTrigger;
  projectId?: string;
  context?: Record<string, unknown>;
}): Promise<void> {
  const rules = await prisma.projectAutomationRule.findMany({
    where: {
      organizationId: args.organizationId,
      enabled: true,
      trigger: args.trigger,
      OR: [{ projectId: args.projectId ?? null }, { projectId: null }],
    },
    select: {
      id: true,
      name: true,
      action: true,
      actionParams: true,
    },
  });
  if (rules.length === 0) return;
  logger.info("project.automation.evaluated", {
    action: "project_automation",
    organizationId: args.organizationId,
    trigger: args.trigger,
    projectId: args.projectId ?? null,
    matchedRules: rules.length,
  });
}
