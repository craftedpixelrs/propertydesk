/**
 * @swagger
 * /api/v1/documents/{id}/share/{shareId}:
 *   delete:
 *     tags: [documents]
 *     summary: Withdraw an emailed document link
 *     description: |
 *       **Auth:** `requirePermission("document.manage")`
 *       A withdrawn link no longer opens the file, including a permanent one.
 */
import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import { revokeDocumentShare } from "@/server/services/documents/document-share.service";

const paramsSchema = z.object({
  id: z.string().min(1),
  shareId: z.string().min(1),
});

export const DELETE = apiHandler({ paramsSchema }, async ({ params }) => {
  const ctx = await requirePermission("document.manage");
  const share = await revokeDocumentShare({
    organizationId: ctx.organization.organizationId,
    actorUserId: ctx.session.user.id,
    documentId: params.id,
    shareId: params.shareId,
  });
  return { data: share };
});
