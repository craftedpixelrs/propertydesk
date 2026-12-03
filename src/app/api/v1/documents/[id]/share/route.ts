/**
 * @swagger
 * /api/v1/documents/{id}/share:
 *   get:
 *     tags: [documents]
 *     summary: List emailed links for one document
 *     description: |
 *       **Auth:** `requirePermission("document.manage")`
 *       The token itself is not returned.
 *   post:
 *     tags: [documents]
 *     summary: Email a team member a link to this document
 *     description: |
 *       **Auth:** `requirePermission("document.manage")`
 *       The recipient must be an active member of the same organization.
 *       `permanent: false` expires after 24 hours. `permanent: true` lasts until revoked.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [recipientUserId, permanent]
 *             properties:
 *               recipientUserId: { type: string }
 *               permanent: { type: boolean }
 */
import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import {
  listDocumentShares,
  sendDocumentShare,
} from "@/server/services/documents/document-share.service";

const paramsSchema = z.object({ id: z.string().min(1) });
const bodySchema = z.object({
  recipientUserId: z.string().min(1),
  permanent: z.boolean(),
});

export const GET = apiHandler({ paramsSchema }, async ({ params }) => {
  const ctx = await requirePermission("document.manage");
  const shares = await listDocumentShares({
    organizationId: ctx.organization.organizationId,
    documentId: params.id,
  });
  return { data: shares };
});

export const POST = apiHandler({ paramsSchema, bodySchema }, async ({ params, body }) => {
  const ctx = await requirePermission("document.manage");
  const share = await sendDocumentShare({
    organizationId: ctx.organization.organizationId,
    actorUserId: ctx.session.user.id,
    documentId: params.id,
    recipientUserId: body.recipientUserId,
    permanent: body.permanent,
  });
  return { data: share };
});
