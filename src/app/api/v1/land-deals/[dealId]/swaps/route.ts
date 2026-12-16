import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import { addLandDealSwap } from "@/server/services/projects/land.service";

const paramsSchema = z.object({ dealId: z.string().min(1) });

const bodySchema = z.object({
  unitId: z.string().min(1).max(64),
  agreedValue: z.union([z.number(), z.string()]),
  currency: z.string().max(10).optional().nullable(),
  handedOverAt: z.string().max(40).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

export const POST = apiHandler({ bodySchema, paramsSchema }, async ({ body, params }) => {
  const ctx = await requirePermission("project.costs");
  const updated = await addLandDealSwap({
    organizationId: ctx.organization.organizationId,
    actorUserId: ctx.session.user.id,
    dealId: params.dealId,
    ...body,
  });
  return { data: updated, status: 201 };
});

/**
 * @swagger
 * /api/v1/land-deals/{dealId}/swaps:
 *   post:
 *     tags:
 *       - projects
 *     summary: Add a unit swap to a land deal
 *     description: |
 *       **Auth:** `requirePermission("project.costs")`
 */
