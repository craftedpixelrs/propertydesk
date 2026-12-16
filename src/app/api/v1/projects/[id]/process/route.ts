import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import { listProjectSteps, startProjectProcess } from "@/server/services/projects/process.service";

const paramsSchema = z.object({ id: z.string().min(1) });

/**
 * `GET /api/v1/projects/{id}/process` — tok projekta: svi koraci,
 * podkoraci, stavke spiska dokumenata i izračunat napredak.
 * Vidljivo svakome sa `project.read`.
 *
 * `POST /api/v1/projects/{id}/process { action: "start" }` — pokreće
 * tok (dodaje korake iz standardnog šablona). Bezbedno je zvati više
 * puta; postojeći koraci se ne diraju. Traži `project.process`.
 */
export const GET = apiHandler({ paramsSchema }, async ({ params }) => {
  const ctx = await requirePermission("project.read");
  const data = await listProjectSteps({
    organizationId: ctx.organization.organizationId,
    projectId: params.id,
  });
  return { data };
});

const bodySchema = z.object({
  action: z.literal("start"),
});

export const POST = apiHandler({ bodySchema, paramsSchema }, async ({ params }) => {
  const ctx = await requirePermission("project.process");
  const data = await startProjectProcess({
    organizationId: ctx.organization.organizationId,
    projectId: params.id,
    actorUserId: ctx.session.user.id,
  });
  return { data };
});

/**
 * @swagger
 * /api/v1/projects/{id}/process:
 *   get:
 *     tags:
 *       - projects
 *     summary: Project process steps
 *     description: |
 *       **Auth:** `requirePermission("project.read")`
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       "200":
 *         description: OK
 *   post:
 *     tags:
 *       - projects
 *     summary: Start project process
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
 *               action:
 *                 type: string
 *                 enum: [start]
 *     responses:
 *       "200":
 *         description: OK
 */
