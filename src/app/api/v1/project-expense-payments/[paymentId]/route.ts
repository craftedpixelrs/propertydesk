import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import { deleteExpensePayment } from "@/server/services/projects/expenses.service";

const paramsSchema = z.object({ paymentId: z.string().min(1) });

export const DELETE = apiHandler({ paramsSchema }, async ({ params }) => {
  const ctx = await requirePermission("project.costs");
  await deleteExpensePayment({
    organizationId: ctx.organization.organizationId,
    actorUserId: ctx.session.user.id,
    paymentId: params.paymentId,
  });
  return { data: { ok: true } };
});

/**
 * @swagger
 * /api/v1/project-expense-payments/{paymentId}:
 *   delete:
 *     tags:
 *       - projects
 *     summary: Delete a project expense payment
 *     description: |
 *       **Auth:** `requirePermission("project.costs")`
 */
