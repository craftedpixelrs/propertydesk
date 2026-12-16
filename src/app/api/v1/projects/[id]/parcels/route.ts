import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import {
  PARCEL_MORTGAGE_STATUSES,
  createProjectParcel,
  listProjectParcels,
} from "@/server/services/projects/land.service";

const paramsSchema = z.object({ id: z.string().min(1) });
const mortgageStatusSchema = z.enum(PARCEL_MORTGAGE_STATUSES);

export const GET = apiHandler({ paramsSchema }, async ({ params, searchParams }) => {
  const ctx = await requirePermission("project.read");
  const includeArchived =
    searchParams.get("includeArchived") === "1" || searchParams.get("includeArchived") === "true";
  const items = await listProjectParcels({
    organizationId: ctx.organization.organizationId,
    projectId: params.id,
    includeArchived,
  });
  return { data: { items } };
});

const createSchema = z.object({
  cadastreNumber: z.string().min(1).max(120),
  cadastralMunicipality: z.string().max(200).optional().nullable(),
  area: z.union([z.number(), z.string()]).optional().nullable(),
  address: z.string().max(500).optional().nullable(),
  mortgageStatus: mortgageStatusSchema.optional().nullable(),
  mortgageHolder: z.string().max(200).optional().nullable(),
  mortgageAmount: z.union([z.number(), z.string()]).optional().nullable(),
  mortgageCurrency: z.string().max(10).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

export const POST = apiHandler(
  { bodySchema: createSchema, paramsSchema },
  async ({ body, params }) => {
    const ctx = await requirePermission("project.costs");
    const created = await createProjectParcel({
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
 * /api/v1/projects/{id}/parcels:
 *   get:
 *     tags:
 *       - projects
 *     summary: List project parcels
 *     description: |
 *       **Auth:** `requirePermission("project.read")`
 *   post:
 *     tags:
 *       - projects
 *     summary: Add a project parcel
 *     description: |
 *       **Auth:** `requirePermission("project.costs")`
 */
