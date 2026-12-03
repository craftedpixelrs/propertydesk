/**
 * @swagger
 * /api/v1/organization/viber:
 *   get:
 *     tags: [organization]
 *     summary: Read Viber payment-notice settings
 *     description: |
 *       **Auth:** `requirePermission("organization.viber")`
 *       Investor organization only. The token is never returned.
 *     responses:
 *       "200":
 *         description: OK
 *   put:
 *     tags: [organization]
 *     summary: Save Viber payment-notice settings
 *     description: |
 *       **Auth:** `requirePermission("organization.viber")`
 *       Investor organization only. Blank authToken keeps the stored token.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [enabled, senderName, senderPhone]
 *             properties:
 *               enabled: { type: boolean }
 *               senderName: { type: string }
 *               senderPhone: { type: string }
 *               authToken: { type: string }
 *     responses:
 *       "200":
 *         description: OK
 */
import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import {
  getViberSettings,
  saveViberSettings,
} from "@/server/services/messaging/viber-settings.service";

const bodySchema = z.object({
  enabled: z.boolean(),
  senderName: z.string().max(80),
  senderPhone: z.string().max(32),
  authToken: z.string().max(2000).optional(),
});

export const GET = apiHandler({}, async () => {
  const ctx = await requirePermission("organization.viber");
  const settings = await getViberSettings(ctx.organization.organizationId);
  return { data: settings };
});

export const PUT = apiHandler({ bodySchema }, async ({ body }) => {
  const ctx = await requirePermission("organization.viber");
  const settings = await saveViberSettings({
    organizationId: ctx.organization.organizationId,
    actorUserId: ctx.session.user.id,
    enabled: body.enabled,
    senderName: body.senderName,
    senderPhone: body.senderPhone,
    authToken: body.authToken,
  });
  return { data: settings };
});
