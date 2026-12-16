import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import { removeLandDealSwap, updateLandDealSwap } from "@/server/services/projects/land.service";

const paramsSchema = z.object({ swapId: z.string().min(1) });

const patchSchema = z.object({
  agreedValue: z.union([z.number(), z.string()]).optional(),
  currency: z.string().max(10).optional().nullable(),
  handedOverAt: z.string().max(40).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

export const PATCH = apiHandler(
  { bodySchema: patchSchema, paramsSchema },
  async ({ body, params }) => {
    const ctx = await requirePermission("project.costs");
    await updateLandDealSwap({
      organizationId: ctx.organization.organizationId,
      actorUserId: ctx.session.user.id,
      swapId: params.swapId,
      patch: body,
    });
    return { data: { ok: true } };
  },
);

export const DELETE = apiHandler({ paramsSchema }, async ({ params }) => {
  const ctx = await requirePermission("project.costs");
  await removeLandDealSwap({
    organizationId: ctx.organization.organizationId,
    actorUserId: ctx.session.user.id,
    swapId: params.swapId,
  });
  return { data: { ok: true } };
});

/**
 * @swagger
 * /api/v1/land-deal-swaps/{swapId}:
 *   patch:
 *     tags:
 *       - projects
 *     summary: Update a land deal swap
 *     description: |
 *       **Auth:** `requirePermission("project.costs")`
 *   delete:
 *     tags:
 *       - projects
 *     summary: Remove a land deal swap
 *     description: |
 *       **Auth:** `requirePermission("project.costs")`
 */
