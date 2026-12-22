import "server-only";

import type { Prisma, ProjectCustomFieldType } from "@prisma/client";

import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";

export interface UpsertFieldDefinitionArgs {
  organizationId: string;
  key: string;
  label: string;
  type: ProjectCustomFieldType;
  helpText?: string;
  isRequired?: boolean;
  sortOrder?: number;
  options?: Prisma.InputJsonValue;
}

export async function upsertFieldDefinition(
  args: UpsertFieldDefinitionArgs,
): Promise<string> {
  if (!/^[a-z0-9_]+$/.test(args.key)) {
    throw DomainErrors.validation(
      "Šifra polja sme da sadrži samo mala slova, cifre i donju crtu.",
    );
  }
  const row = await prisma.projectCustomFieldDefinition.upsert({
    where: {
      organizationId_key: {
        organizationId: args.organizationId,
        key: args.key,
      },
    },
    update: {
      label: args.label,
      type: args.type,
      helpText: args.helpText ?? null,
      isRequired: args.isRequired ?? false,
      sortOrder: args.sortOrder ?? 0,
      options: args.options ?? {},
      archivedAt: null,
    },
    create: {
      organizationId: args.organizationId,
      key: args.key,
      label: args.label,
      type: args.type,
      helpText: args.helpText ?? null,
      isRequired: args.isRequired ?? false,
      sortOrder: args.sortOrder ?? 0,
      options: args.options ?? {},
    },
  });
  return row.id;
}

export async function archiveFieldDefinition(args: {
  organizationId: string;
  definitionId: string;
}): Promise<void> {
  const current = await prisma.projectCustomFieldDefinition.findUnique({
    where: { id: args.definitionId },
    select: { organizationId: true },
  });
  if (!current) return;
  if (current.organizationId !== args.organizationId) {
    throw DomainErrors.forbidden("Polje ne pripada ovoj organizaciji.");
  }
  await prisma.projectCustomFieldDefinition.update({
    where: { id: args.definitionId },
    data: { archivedAt: new Date() },
  });
}

export async function listFieldDefinitions(args: {
  organizationId: string;
  includeArchived?: boolean;
}) {
  return prisma.projectCustomFieldDefinition.findMany({
    where: {
      organizationId: args.organizationId,
      ...(args.includeArchived ? {} : { archivedAt: null }),
    },
    orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
  });
}

export async function setFieldValue(args: {
  organizationId: string;
  projectId: string;
  definitionId: string;
  value: string;
  updatedByUserId?: string;
}): Promise<void> {
  const definition = await prisma.projectCustomFieldDefinition.findUnique({
    where: { id: args.definitionId },
    select: { organizationId: true, archivedAt: true },
  });
  if (!definition) throw DomainErrors.notFound("Polje");
  if (definition.organizationId !== args.organizationId) {
    throw DomainErrors.forbidden("Polje ne pripada ovoj organizaciji.");
  }
  if (definition.archivedAt) {
    throw DomainErrors.invalidState("Polje je arhivirano i ne prima vrednosti.");
  }
  await prisma.projectCustomFieldValue.upsert({
    where: {
      projectId_definitionId: {
        projectId: args.projectId,
        definitionId: args.definitionId,
      },
    },
    update: {
      value: args.value,
      updatedByUserId: args.updatedByUserId ?? null,
    },
    create: {
      organizationId: args.organizationId,
      projectId: args.projectId,
      definitionId: args.definitionId,
      value: args.value,
      updatedByUserId: args.updatedByUserId ?? null,
    },
  });
}

export async function listProjectFieldValues(args: {
  organizationId: string;
  projectId: string;
}) {
  return prisma.projectCustomFieldValue.findMany({
    where: {
      organizationId: args.organizationId,
      projectId: args.projectId,
    },
    include: {
      definition: true,
    },
    orderBy: { definition: { sortOrder: "asc" } },
  });
}
