import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import {
  PROJECT_PARTY_KINDS,
  createProjectParty,
  listProjectParties,
} from "@/server/services/projects/parties.service";

const kindSchema = z.enum(PROJECT_PARTY_KINDS);

export const GET = apiHandler({}, async ({ searchParams }) => {
  const ctx = await requirePermission("project.costs");
  const kindParam = searchParams.get("kind");
  const includeArchived =
    searchParams.get("includeArchived") === "1" || searchParams.get("includeArchived") === "true";
  const parsedKind = kindParam ? kindSchema.safeParse(kindParam) : null;
  const items = await listProjectParties({
    organizationId: ctx.organization.organizationId,
    kind: parsedKind?.success ? parsedKind.data : null,
    includeArchived,
  });
  return { data: { items } };
});

const createSchema = z.object({
  name: z.string().min(1).max(200),
  kind: kindSchema.optional().nullable(),
  taxId: z.string().max(60).optional().nullable(),
  address: z.string().max(500).optional().nullable(),
  email: z.string().max(200).optional().nullable(),
  phone: z.string().max(60).optional().nullable(),
  iban: z.string().max(60).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

export const POST = apiHandler({ bodySchema: createSchema }, async ({ body }) => {
  const ctx = await requirePermission("project.costs");
  const created = await createProjectParty({
    organizationId: ctx.organization.organizationId,
    actorUserId: ctx.session.user.id,
    ...body,
  });
  return { data: created, status: 201 };
});

/**
 * @swagger
 * /api/v1/project-parties:
 *   get:
 *     tags:
 *       - projects
 *     summary: List project parties
 *     description: |
 *       **Auth:** `requirePermission("project.costs")`
 *     responses:
 *       "200":
 *         description: OK
 *   post:
 *     tags:
 *       - projects
 *     summary: Create a project party
 *     description: |
 *       **Auth:** `requirePermission("project.costs")`
 *     responses:
 *       "201":
 *         description: Created
 */
