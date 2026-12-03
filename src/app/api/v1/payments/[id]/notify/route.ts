/**
 * @swagger
 * /api/v1/payments/{id}/notify:
 *   post:
 *     tags: [payments]
 *     summary: Send a failed payment notice again
 *     description: |
 *       **Auth:** `requirePermission("payment.manage")`
 *       A channel already marked SENT is left alone.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [channel]
 *             properties:
 *               channel: { type: string, enum: [EMAIL, VIBER] }
 *     responses:
 *       "200":
 *         description: OK
 */
import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { DomainErrors } from "@/lib/errors";
import { requirePermission } from "@/server/permissions/require";
import { notifyBuyerAboutPayment } from "@/server/services/sales/payments.service";
import { prisma } from "@/server/db/prisma";

const paramsSchema = z.object({ id: z.string().min(1) });
const bodySchema = z.object({
  channel: z.enum(["EMAIL", "VIBER"]),
});

export const POST = apiHandler({ paramsSchema, bodySchema }, async ({ params, body }) => {
  const ctx = await requirePermission("payment.manage");
  const payment = await prisma.payment.findFirst({
    where: { id: params.id, organizationId: ctx.organization.organizationId },
    select: { id: true },
  });
  if (!payment) throw DomainErrors.notFound("Uplata");
  const result = await notifyBuyerAboutPayment({
    organizationId: ctx.organization.organizationId,
    paymentId: payment.id,
    channel: body.channel,
  });
  return { data: result };
});
