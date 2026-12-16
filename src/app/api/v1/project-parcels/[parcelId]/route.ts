import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import {
  PARCEL_MORTGAGE_STATUSES,
  deleteProjectParcel,
  updateProjectParcel,
} from "@/server/services/projects/land.service";

const paramsSchema = z.object({ parcelId: z.string().min(1) });

const patchSchema = z.object({
  cadastreNumber: z.string().min(1).max(120).optional(),
  cadastralMunicipality: z.string().max(200).optional().nullable(),
  area: z.union([z.number(), z.string()]).optional().nullable(),
  address: z.string().max(500).optional().nullable(),
  mortgageStatus: z.enum(PARCEL_MORTGAGE_STATUSES).optional().nullable(),
  mortgageHolder: z.string().max(200).optional().nullable(),
  mortgageAmount: z.union([z.number(), z.string()]).optional().nullable(),
  mortgageCurrency: z.string().max(10).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  archived: z.boolean().optional(),
});

export const PATCH = apiHandler(
  { bodySchema: patchSchema, paramsSchema },
  async ({ body, params }) => {
    const ctx = await requirePermission("project.costs");
    const updated = await updateProjectParcel({
      organizationId: ctx.organization.organizationId,
      actorUserId: ctx.session.user.id,
      parcelId: params.parcelId,
      patch: body,
    });
    return { data: updated };
  },
);

export const DELETE = apiHandler({ paramsSchema }, async ({ params }) => {
  const ctx = await requirePermission("project.costs");
  await deleteProjectParcel({
    organizationId: ctx.organization.organizationId,
    actorUserId: ctx.session.user.id,
    parcelId: params.parcelId,
  });
  return { data: { ok: true } };
});

/**
 * @swagger
 * /api/v1/project-parcels/{parcelId}:
 *   patch:
 *     tags:
 *       - projects
 *     summary: Update a parcel
 *     description: |
 *       **Auth:** `requirePermission("project.costs")`
 *   delete:
 *     tags:
 *       - projects
 *     summary: Delete a parcel
 *     description: |
 *       **Auth:** `requirePermission("project.costs")`
 */
