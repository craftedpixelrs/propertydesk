import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import {
  approveProjectPhase,
  reopenProjectPhase,
  returnProjectPhase,
  submitProjectPhase,
} from "@/server/services/projects/phases.service";
import { DomainErrors } from "@/lib/errors";

const paramsSchema = z.object({
  id: z.string().min(1),
  phaseKey: z.string().min(1),
});

const bodySchema = z.object({
  action: z.enum(["submit", "approve", "return", "reopen"]),
  reason: z.string().max(500).optional(),
});

/**
 * POST /api/v1/projects/:id/phases/:phaseKey — prelaz faze.
 *
 * `action` je uvek u telu zahteva. Dozvole:
 *   - `submit`: `project.phase_submit` (rukovodilac projekta)
 *   - `approve`, `return`, `reopen`: `project.phase_approve` (vlasnik / admin)
 */
export const POST = apiHandler(
  { paramsSchema, bodySchema },
  async ({ params, body }) => {
    if (body.action === "submit") {
      const ctx = await requirePermission("project.phase_submit");
      const result = await submitProjectPhase({
        organizationId: ctx.organization.organizationId,
        projectId: params.id,
        phaseKey: params.phaseKey,
        actorUserId: ctx.session.user.id,
      });
      return { data: result };
    }
    if (body.action === "approve") {
      const ctx = await requirePermission("project.phase_approve");
      await approveProjectPhase({
        organizationId: ctx.organization.organizationId,
        projectId: params.id,
        phaseKey: params.phaseKey,
        actorUserId: ctx.session.user.id,
      });
      return { data: { ok: true } };
    }
    if (body.action === "return") {
      const ctx = await requirePermission("project.phase_approve");
      const reason = body.reason?.trim();
      if (!reason) {
        throw DomainErrors.validation("Razlog vraćanja je obavezan.", {
          reason: ["Razlog je obavezan."],
        });
      }
      await returnProjectPhase({
        organizationId: ctx.organization.organizationId,
        projectId: params.id,
        phaseKey: params.phaseKey,
        actorUserId: ctx.session.user.id,
        reason,
      });
      return { data: { ok: true } };
    }
    // body.action === "reopen"
    const ctx = await requirePermission("project.phase_approve");
    const reason = body.reason?.trim();
    if (!reason) {
      throw DomainErrors.validation("Razlog ponovnog otvaranja je obavezan.", {
        reason: ["Razlog je obavezan."],
      });
    }
    await reopenProjectPhase({
      organizationId: ctx.organization.organizationId,
      projectId: params.id,
      phaseKey: params.phaseKey,
      actorUserId: ctx.session.user.id,
      reason,
    });
    return { data: { ok: true } };
  },
);

/**
 * @swagger
 * /api/v1/projects/{id}/phases/{phaseKey}:
 *   post:
 *     tags:
 *       - projects
 *     summary: Phase transition (submit / approve / return / reopen)
 *     description: |
 *       **Auth:**
 *       - `submit`  → `requirePermission("project.phase_submit")`
 *       - `approve` → `requirePermission("project.phase_approve")`
 *       - `return`  → `requirePermission("project.phase_approve")`
 *       - `reopen`  → `requirePermission("project.phase_approve")`
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: phaseKey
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
 *                 enum: [submit, approve, return, reopen]
 *               reason:
 *                 type: string
 *     responses:
 *       "200":
 *         description: OK
 */
