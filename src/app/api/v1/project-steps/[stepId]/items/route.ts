import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import { addProjectStepItem } from "@/server/services/projects/process.service";

const paramsSchema = z.object({ stepId: z.string().min(1) });

const bodySchema = z.object({
  label: z.string().min(1).max(160),
});

export const POST = apiHandler({ paramsSchema, bodySchema }, async ({ params, body }) => {
  const ctx = await requirePermission("project.process");
  const data = await addProjectStepItem({
    organizationId: ctx.organization.organizationId,
    stepId: params.stepId,
    actorUserId: ctx.session.user.id,
    label: body.label,
  });
  return { data, status: 201 };
});

/**
 * @swagger
 * /api/v1/project-steps/{stepId}/items:
 *   post:
 *     tags:
 *       - projects
 *     summary: Add step document item
 *     description: |
 *       **Auth:** `requirePermission("project.process")`
 *     parameters:
 *       - in: path
 *         name: stepId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       "201":
 *         description: Created
 */
