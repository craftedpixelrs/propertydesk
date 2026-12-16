import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import {
  PROJECT_EXPENSE_CATEGORIES,
  deleteProjectExpense,
  updateProjectExpense,
} from "@/server/services/projects/expenses.service";

const paramsSchema = z.object({ expenseId: z.string().min(1) });

const patchSchema = z.object({
  category: z.enum(PROJECT_EXPENSE_CATEGORIES).optional().nullable(),
  description: z.string().min(1).max(500).optional(),
  stepId: z.string().min(1).max(64).optional().nullable(),
  partyId: z.string().min(1).max(64).optional().nullable(),
  invoiceNumber: z.string().max(120).optional().nullable(),
  invoiceDate: z.string().max(40).optional().nullable(),
  dueDate: z.string().max(40).optional().nullable(),
  grossAmount: z.union([z.number(), z.string().min(1)]).optional(),
  currency: z.string().max(10).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

export const PATCH = apiHandler(
  { bodySchema: patchSchema, paramsSchema },
  async ({ body, params }) => {
    const ctx = await requirePermission("project.costs");
    const updated = await updateProjectExpense({
      organizationId: ctx.organization.organizationId,
      actorUserId: ctx.session.user.id,
      expenseId: params.expenseId,
      patch: body,
    });
    return { data: updated };
  },
);

export const DELETE = apiHandler({ paramsSchema }, async ({ params }) => {
  const ctx = await requirePermission("project.costs");
  await deleteProjectExpense({
    organizationId: ctx.organization.organizationId,
    actorUserId: ctx.session.user.id,
    expenseId: params.expenseId,
  });
  return { data: { ok: true } };
});

/**
 * @swagger
 * /api/v1/project-expenses/{expenseId}:
 *   patch:
 *     tags:
 *       - projects
 *     summary: Update a project expense
 *     description: |
 *       **Auth:** `requirePermission("project.costs")`
 *   delete:
 *     tags:
 *       - projects
 *     summary: Delete a project expense
 *     description: |
 *       **Auth:** `requirePermission("project.costs")`
 */
