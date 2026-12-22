import "server-only";

import type { ProjectParticipantRole } from "@prisma/client";

import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";

export interface AddParticipantArgs {
  organizationId: string;
  projectId: string;
  role: ProjectParticipantRole;
  userId?: string;
  partyId?: string;
  displayName?: string;
  responsibilityNote?: string;
}

export async function addParticipant(args: AddParticipantArgs): Promise<string> {
  if (!args.userId && !args.partyId && !args.displayName) {
    throw DomainErrors.validation(
      "Potreban je bar jedan izvor identiteta: korisnik, druga strana ili ime.",
    );
  }
  const row = await prisma.projectParticipant.create({
    data: {
      organizationId: args.organizationId,
      projectId: args.projectId,
      role: args.role,
      userId: args.userId ?? null,
      partyId: args.partyId ?? null,
      displayName: args.displayName ?? null,
      responsibilityNote: args.responsibilityNote ?? null,
    },
  });
  return row.id;
}

export async function removeParticipant(args: {
  organizationId: string;
  participantId: string;
}): Promise<void> {
  const row = await prisma.projectParticipant.findUnique({
    where: { id: args.participantId },
    select: { organizationId: true },
  });
  if (!row) return;
  if (row.organizationId !== args.organizationId) {
    throw DomainErrors.forbidden("Učesnik ne pripada ovoj organizaciji.");
  }
  await prisma.projectParticipant.delete({ where: { id: args.participantId } });
}

export async function listProjectParticipants(args: {
  organizationId: string;
  projectId: string;
}) {
  return prisma.projectParticipant.findMany({
    where: {
      organizationId: args.organizationId,
      projectId: args.projectId,
    },
    include: {
      user: { select: { id: true, name: true, email: true } },
      party: { select: { id: true, name: true, kind: true } },
    },
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
  });
}
