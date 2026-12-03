/**
 * @swagger
 * /api/v1/organization/viber/test:
 *   post:
 *     tags: [organization]
 *     summary: Send a Viber test message
 *     description: |
 *       **Auth:** `requirePermission("organization.viber")`
 *       Does not write a buyer notice.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [phone]
 *             properties:
 *               phone: { type: string }
 *     responses:
 *       "200":
 *         description: OK
 */
import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import { sendViberTest } from "@/server/services/messaging/viber-settings.service";

const bodySchema = z.object({
  phone: z.string().min(6).max(32),
});

export const POST = apiHandler({ bodySchema }, async ({ body }) => {
  const ctx = await requirePermission("organization.viber");
  await sendViberTest({
    organizationId: ctx.organization.organizationId,
    actorUserId: ctx.session.user.id,
    phone: body.phone,
  });
  return { data: { sent: true } };
});
