import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import { setDocumentVisibility, softDeleteDocument } from "@/server/services/documents.service";
import { assertStepPhaseEditable } from "@/server/services/projects/process.service";
import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";

const paramsSchema = z.object({ id: z.string().min(1) });

const patchSchema = z.object({
  visibility: z.enum(["INTERNAL", "RESIDENT_SHARED"]),
});

export const PATCH = apiHandler(
  { paramsSchema, bodySchema: patchSchema },
  async ({ params, body }) => {
    const ctx = await requirePermission("document.manage");
    const doc = await setDocumentVisibility({
      organizationId: ctx.organization.organizationId,
      actorUserId: ctx.session.user.id,
      documentId: params.id,
      visibility: body.visibility,
    });
    return { data: { id: doc.id, visibility: doc.visibility } };
  },
);

export const DELETE = apiHandler({ paramsSchema }, async ({ params }) => {
  const ctx = await requirePermission("document.manage");
  // Dokument na koraku projekta ne sme da se briše dok je faza zatvorena
  // (SUBMITTED / APPROVED / zaključana). Učitaj entityType pre brisanja.
  const existing = await prisma.document.findFirst({
    where: { id: params.id, organizationId: ctx.organization.organizationId },
    select: { id: true, entityType: true, entityId: true },
  });
  if (!existing) throw DomainErrors.notFound("Dokument");
  if (existing.entityType === "ProjectStep") {
    const step = await prisma.projectStep.findFirst({
      where: { id: existing.entityId, organizationId: ctx.organization.organizationId },
      select: { id: true, projectId: true },
    });
    if (step) {
      await assertStepPhaseEditable({
        organizationId: ctx.organization.organizationId,
        projectId: step.projectId,
        stepId: step.id,
      });
    }
  } else if (existing.entityType === "ProjectStepItem") {
    const item = await prisma.projectStepItem.findFirst({
      where: { id: existing.entityId, organizationId: ctx.organization.organizationId },
      select: { id: true, stepId: true, step: { select: { projectId: true } } },
    });
    if (item) {
      await assertStepPhaseEditable({
        organizationId: ctx.organization.organizationId,
        projectId: item.step.projectId,
        stepId: item.stepId,
      });
    }
  }
  const doc = await softDeleteDocument({
    organizationId: ctx.organization.organizationId,
    actorUserId: ctx.session.user.id,
    documentId: params.id,
  });
  return { data: doc };
});

/**
 * @swagger
 * /api/v1/documents/{id}:
 *   delete:
 *     tags:
 *       - documents
 *     summary: Delete documents
 *     description: |
 *       **Auth:** `requirePermission("document.manage")`
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       "200":
 *         description: |
 *           OK
 *       "401":
 *         $ref: "#/components/responses/Unauthenticated"
 *       "403":
 *         $ref: "#/components/responses/Forbidden"
 */
