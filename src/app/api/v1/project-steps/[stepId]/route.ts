import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import {
  deleteProjectStep,
  updateProjectStep,
  PROJECT_STEP_STATUSES,
} from "@/server/services/projects/process.service";

const paramsSchema = z.object({ stepId: z.string().min(1) });

const patchSchema = z.object({
  version: z.number().int().nonnegative(),
  patch: z.object({
    name: z.string().min(1).max(160).optional(),
    description: z.string().max(2000).nullable().optional(),
    status: z.enum(PROJECT_STEP_STATUSES).optional(),
    dueDate: z.coerce.date().nullable().optional(),
    assignedUserId: z.string().min(1).nullable().optional(),
    buildingId: z.string().min(1).nullable().optional(),
    decisionNumber: z.string().max(80).nullable().optional(),
    decisionIssuer: z.string().max(160).nullable().optional(),
    decisionDate: z.coerce.date().nullable().optional(),
    decisionValidUntil: z.coerce.date().nullable().optional(),
    notes: z.string().max(2000).nullable().optional(),
  }),
});

export const PATCH = apiHandler(
  { paramsSchema, bodySchema: patchSchema },
  async ({ params, body }) => {
    const ctx = await requirePermission("project.process");
    const data = await updateProjectStep({
      organizationId: ctx.organization.organizationId,
      stepId: params.stepId,
      actorUserId: ctx.session.user.id,
      version: body.version,
      patch: body.patch,
    });
    return { data };
  },
);

export const DELETE = apiHandler({ paramsSchema }, async ({ params }) => {
  const ctx = await requirePermission("project.process");
  await deleteProjectStep({
    organizationId: ctx.organization.organizationId,
    stepId: params.stepId,
    actorUserId: ctx.session.user.id,
  });
  return { data: { ok: true } };
});

/**
 * @swagger
 * /api/v1/project-steps/{stepId}:
 *   patch:
 *     tags:
 *       - projects
 *     summary: Update project step
 *     description: |
 *       **Auth:** `requirePermission("project.process")`
 *     parameters:
 *       - in: path
 *         name: stepId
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
 *               version:
 *                 type: integer
 *               patch:
 *                 type: object
 *     responses:
 *       "200":
 *         description: OK
 *   delete:
 *     tags:
 *       - projects
 *     summary: Delete project step
 *     description: |
 *       **Auth:** `requirePermission("project.process")`
 *     parameters:
 *       - in: path
 *         name: stepId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       "200":
 *         description: OK
 */
