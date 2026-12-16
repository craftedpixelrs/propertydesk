import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import { createProjectStep } from "@/server/services/projects/process.service";

const paramsSchema = z.object({ id: z.string().min(1) });

const bodySchema = z.object({
  parentId: z.string().min(1).nullable().optional(),
  name: z.string().min(1).max(160),
  description: z.string().max(2000).nullable().optional(),
  buildingId: z.string().min(1).nullable().optional(),
});

/**
 * `POST /api/v1/projects/{id}/steps` — dodaje sopstveni korak ili
 * podkorak u tok projekta. Status, rok, odgovorna osoba i rešenje se
 * posle unose preko `PATCH /api/v1/project-steps/{stepId}`.
 */
export const POST = apiHandler({ paramsSchema, bodySchema }, async ({ params, body }) => {
  const ctx = await requirePermission("project.process");
  const data = await createProjectStep({
    organizationId: ctx.organization.organizationId,
    projectId: params.id,
    actorUserId: ctx.session.user.id,
    parentId: body.parentId ?? null,
    name: body.name,
    description: body.description ?? null,
    buildingId: body.buildingId ?? null,
  });
  return { data, status: 201 };
});

/**
 * @swagger
 * /api/v1/projects/{id}/steps:
 *   post:
 *     tags:
 *       - projects
 *     summary: Create project step
 *     description: |
 *       **Auth:** `requirePermission("project.process")`
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *               parentId:
 *                 type: string
 *                 nullable: true
 *               description:
 *                 type: string
 *                 nullable: true
 *               buildingId:
 *                 type: string
 *                 nullable: true
 *     responses:
 *       "201":
 *         description: Created
 */
