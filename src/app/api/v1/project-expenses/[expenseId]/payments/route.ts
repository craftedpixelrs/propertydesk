import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import { addExpensePayment } from "@/server/services/projects/expenses.service";

const paramsSchema = z.object({ expenseId: z.string().min(1) });

const bodySchema = z.object({
  paidAt: z.string().min(1).max(40),
  amount: z.union([z.number(), z.string().min(1)]),
  currency: z.string().max(10).optional().nullable(),
  method: z.string().max(60).optional().nullable(),
  reference: z.string().max(120).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

export const POST = apiHandler({ bodySchema, paramsSchema }, async ({ body, params }) => {
  const ctx = await requirePermission("project.costs");
  const updated = await addExpensePayment({
    organizationId: ctx.organization.organizationId,
    actorUserId: ctx.session.user.id,
    expenseId: params.expenseId,
    ...body,
  });
  return { data: updated, status: 201 };
});

/**
 * @swagger
 * /api/v1/project-expenses/{expenseId}/payments:
 *   post:
 *     tags:
 *       - projects
 *     summary: Record a payment against a project expense
 *     description: |
 *       **Auth:** `requirePermission("project.costs")`
 */
