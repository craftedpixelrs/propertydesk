import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import {
  LAND_DEAL_TYPES,
  createLandDeal,
  listLandDeals,
} from "@/server/services/projects/land.service";

const paramsSchema = z.object({ id: z.string().min(1) });

export const GET = apiHandler({ paramsSchema }, async ({ params }) => {
  const ctx = await requirePermission("project.read");
  const items = await listLandDeals({
    organizationId: ctx.organization.organizationId,
    projectId: params.id,
  });
  return { data: { items } };
});

const createSchema = z.object({
  sellerPartyId: z.string().min(1).max(64),
  parcelId: z.string().min(1).max(64).optional().nullable(),
  dealType: z.enum(LAND_DEAL_TYPES).optional().nullable(),
  cashAmount: z.union([z.number(), z.string()]).optional().nullable(),
  cashCurrency: z.string().max(10).optional().nullable(),
  signedAt: z.string().max(40).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

export const POST = apiHandler(
  { bodySchema: createSchema, paramsSchema },
  async ({ body, params }) => {
    const ctx = await requirePermission("project.costs");
    const created = await createLandDeal({
      organizationId: ctx.organization.organizationId,
      actorUserId: ctx.session.user.id,
      projectId: params.id,
      ...body,
    });
    return { data: created, status: 201 };
  },
);

/**
 * @swagger
 * /api/v1/projects/{id}/land-deals:
 *   get:
 *     tags:
 *       - projects
 *     summary: List land seller deals
 *     description: |
 *       **Auth:** `requirePermission("project.read")`
 *   post:
 *     tags:
 *       - projects
 *     summary: Create a land seller deal
 *     description: |
 *       **Auth:** `requirePermission("project.costs")`
 */
