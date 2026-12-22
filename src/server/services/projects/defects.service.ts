import "server-only";

import type { ProjectDefectSeverity, ProjectDefectStatus } from "@prisma/client";

import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";

export interface CreateDefectArgs {
  organizationId: string;
  projectId: string;
  title: string;
  description?: string;
  severity?: ProjectDefectSeverity;
  stepId?: string;
  buildingId?: string;
  unitId?: string;
  reportedByUserId?: string;
  assignedToUserId?: string;
  assignedToPartyId?: string;
  dueDate?: Date;
}

export async function createDefect(args: CreateDefectArgs): Promise<string> {
  // Sanity: svi vezivni ID-jevi moraju da pripadaju istoj organizaciji.
  if (args.unitId) {
    const unit = await prisma.unit.findUnique({
      where: { id: args.unitId },
      select: { organizationId: true, projectId: true },
    });
    if (!unit || unit.organizationId !== args.organizationId || unit.projectId !== args.projectId) {
      throw DomainErrors.validation("Jedinica ne pripada ovom projektu.");
    }
  }
  if (args.stepId) {
    const step = await prisma.projectStep.findUnique({
      where: { id: args.stepId },
      select: { organizationId: true, projectId: true },
    });
    if (!step || step.organizationId !== args.organizationId || step.projectId !== args.projectId) {
      throw DomainErrors.validation("Korak ne pripada ovom projektu.");
    }
  }

  const row = await prisma.projectDefect.create({
    data: {
      organizationId: args.organizationId,
      projectId: args.projectId,
      title: args.title,
      description: args.description ?? null,
      severity: args.severity ?? "MEDIUM",
      stepId: args.stepId ?? null,
      buildingId: args.buildingId ?? null,
      unitId: args.unitId ?? null,
      reportedByUserId: args.reportedByUserId ?? null,
      assignedToUserId: args.assignedToUserId ?? null,
      assignedToPartyId: args.assignedToPartyId ?? null,
      dueDate: args.dueDate ?? null,
    },
  });
  return row.id;
}

export async function updateDefectStatus(args: {
  organizationId: string;
  defectId: string;
  status: ProjectDefectStatus;
  resolutionNote?: string;
  expectedVersion?: number;
}): Promise<void> {
  const current = await prisma.projectDefect.findUnique({
    where: { id: args.defectId },
    select: { organizationId: true, version: true },
  });
  if (!current) throw DomainErrors.notFound("Nedostatak");
  if (current.organizationId !== args.organizationId) {
    throw DomainErrors.forbidden("Nedostatak ne pripada ovoj organizaciji.");
  }
  if (args.expectedVersion !== undefined && current.version !== args.expectedVersion) {
    throw DomainErrors.optimisticLock();
  }

  const resolved = args.status === "RESOLVED" || args.status === "CLOSED";
  await prisma.projectDefect.update({
    where: { id: args.defectId },
    data: {
      status: args.status,
      resolutionNote: args.resolutionNote ?? null,
      resolvedAt: resolved ? new Date() : null,
      version: { increment: 1 },
    },
  });
}

export async function listProjectDefects(args: {
  organizationId: string;
  projectId: string;
  status?: ProjectDefectStatus;
}) {
  return prisma.projectDefect.findMany({
    where: {
      organizationId: args.organizationId,
      projectId: args.projectId,
      ...(args.status ? { status: args.status } : {}),
    },
    include: {
      step: { select: { id: true, name: true, templateKey: true } },
      building: { select: { id: true, name: true, code: true } },
      unit: { select: { id: true, code: true } },
      assignedToUser: { select: { id: true, name: true, email: true } },
      assignedToParty: { select: { id: true, name: true } },
    },
    orderBy: [
      { status: "asc" },
      { severity: "desc" },
      { createdAt: "desc" },
    ],
  });
}
