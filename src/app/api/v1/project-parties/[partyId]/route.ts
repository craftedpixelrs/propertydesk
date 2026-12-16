import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import {
  PROJECT_PARTY_KINDS,
  deleteProjectParty,
  updateProjectParty,
} from "@/server/services/projects/parties.service";

const paramsSchema = z.object({ partyId: z.string().min(1) });

const patchSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  kind: z.enum(PROJECT_PARTY_KINDS).optional().nullable(),
  taxId: z.string().max(60).optional().nullable(),
  address: z.string().max(500).optional().nullable(),
  email: z.string().max(200).optional().nullable(),
  phone: z.string().max(60).optional().nullable(),
  iban: z.string().max(60).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  archived: z.boolean().optional(),
});

export const PATCH = apiHandler(
  { bodySchema: patchSchema, paramsSchema },
  async ({ body, params }) => {
    const ctx = await requirePermission("project.costs");
    const updated = await updateProjectParty({
      organizationId: ctx.organization.organizationId,
      actorUserId: ctx.session.user.id,
      partyId: params.partyId,
      patch: body,
    });
    return { data: updated };
  },
);

export const DELETE = apiHandler({ paramsSchema }, async ({ params }) => {
  const ctx = await requirePermission("project.costs");
  await deleteProjectParty({
    organizationId: ctx.organization.organizationId,
    actorUserId: ctx.session.user.id,
    partyId: params.partyId,
  });
  return { data: { ok: true } };
});

/**
 * @swagger
 * /api/v1/project-parties/{partyId}:
 *   patch:
 *     tags:
 *       - projects
 *     summary: Update a project party
 *     description: |
 *       **Auth:** `requirePermission("project.costs")`
 *   delete:
 *     tags:
 *       - projects
 *     summary: Delete a project party
 *     description: |
 *       **Auth:** `requirePermission("project.costs")`
 */
