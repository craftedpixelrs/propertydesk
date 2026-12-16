import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import {
  LAND_DEAL_TYPES,
  deleteLandDeal,
  updateLandDeal,
} from "@/server/services/projects/land.service";

const paramsSchema = z.object({ dealId: z.string().min(1) });

const patchSchema = z.object({
  parcelId: z.string().min(1).max(64).optional().nullable(),
  dealType: z.enum(LAND_DEAL_TYPES).optional().nullable(),
  cashAmount: z.union([z.number(), z.string()]).optional().nullable(),
  cashCurrency: z.string().max(10).optional().nullable(),
  signedAt: z.string().max(40).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  archived: z.boolean().optional(),
});

export const PATCH = apiHandler(
  { bodySchema: patchSchema, paramsSchema },
  async ({ body, params }) => {
    const ctx = await requirePermission("project.costs");
    const updated = await updateLandDeal({
      organizationId: ctx.organization.organizationId,
      actorUserId: ctx.session.user.id,
      dealId: params.dealId,
      patch: body,
    });
    return { data: updated };
  },
);

export const DELETE = apiHandler({ paramsSchema }, async ({ params }) => {
  const ctx = await requirePermission("project.costs");
  await deleteLandDeal({
    organizationId: ctx.organization.organizationId,
    actorUserId: ctx.session.user.id,
    dealId: params.dealId,
  });
  return { data: { ok: true } };
});

/**
 * @swagger
 * /api/v1/land-deals/{dealId}:
 *   patch:
 *     tags:
 *       - projects
 *     summary: Update a land deal
 *     description: |
 *       **Auth:** `requirePermission("project.costs")`
 *   delete:
 *     tags:
 *       - projects
 *     summary: Delete a land deal
 *     description: |
 *       **Auth:** `requirePermission("project.costs")`
 */
