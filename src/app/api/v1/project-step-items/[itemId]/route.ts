import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import {
  deleteProjectStepItem,
  updateProjectStepItem,
} from "@/server/services/projects/process.service";

const paramsSchema = z.object({ itemId: z.string().min(1) });

const patchSchema = z.object({
  label: z.string().min(1).max(160).optional(),
  notRequired: z.boolean().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

export const PATCH = apiHandler(
  { paramsSchema, bodySchema: patchSchema },
  async ({ params, body }) => {
    const ctx = await requirePermission("project.process");
    const data = await updateProjectStepItem({
      organizationId: ctx.organization.organizationId,
      itemId: params.itemId,
      actorUserId: ctx.session.user.id,
      patch: body,
    });
    return { data };
  },
);

export const DELETE = apiHandler({ paramsSchema }, async ({ params }) => {
  const ctx = await requirePermission("project.process");
  await deleteProjectStepItem({
    organizationId: ctx.organization.organizationId,
    itemId: params.itemId,
    actorUserId: ctx.session.user.id,
  });
  return { data: { ok: true } };
});

/**
 * @swagger
 * /api/v1/project-step-items/{itemId}:
 *   patch:
 *     tags:
 *       - projects
 *     summary: Update step item
 *     description: |
 *       **Auth:** `requirePermission("project.process")`
 *     parameters:
 *       - in: path
 *         name: itemId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       "200":
 *         description: OK
 *   delete:
 *     tags:
 *       - projects
 *     summary: Delete step item
 *     description: |
 *       **Auth:** `requirePermission("project.process")`
 *     parameters:
 *       - in: path
 *         name: itemId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       "200":
 *         description: OK
 */
