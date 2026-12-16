import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import {
  PROJECT_EXPENSE_CATEGORIES,
  createProjectExpense,
  listProjectExpenses,
  summarizeProjectExpenses,
} from "@/server/services/projects/expenses.service";

const paramsSchema = z.object({ id: z.string().min(1) });
const categorySchema = z.enum(PROJECT_EXPENSE_CATEGORIES);

export const GET = apiHandler({ paramsSchema }, async ({ params, searchParams }) => {
  const ctx = await requirePermission("project.costs");
  const categoryParam = searchParams.get("category");
  const parsedCategory = categoryParam ? categorySchema.safeParse(categoryParam) : null;
  const partyId = searchParams.get("partyId") ?? null;
  const stepId = searchParams.get("stepId") ?? null;
  const [items, summary] = await Promise.all([
    listProjectExpenses({
      organizationId: ctx.organization.organizationId,
      projectId: params.id,
      category: parsedCategory?.success ? parsedCategory.data : null,
      partyId,
      stepId,
    }),
    summarizeProjectExpenses({
      organizationId: ctx.organization.organizationId,
      projectId: params.id,
    }),
  ]);
  return { data: { items, summary } };
});

const createSchema = z.object({
  category: categorySchema.optional().nullable(),
  description: z.string().min(1).max(500),
  stepId: z.string().min(1).max(64).optional().nullable(),
  partyId: z.string().min(1).max(64).optional().nullable(),
  invoiceNumber: z.string().max(120).optional().nullable(),
  invoiceDate: z.string().max(40).optional().nullable(),
  dueDate: z.string().max(40).optional().nullable(),
  grossAmount: z.union([z.number(), z.string().min(1)]),
  currency: z.string().max(10).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

export const POST = apiHandler(
  { bodySchema: createSchema, paramsSchema },
  async ({ body, params }) => {
    const ctx = await requirePermission("project.costs");
    const created = await createProjectExpense({
      organizationId: ctx.organization.organizationId,
      actorUserId: ctx.session.user.id,
      projectId: params.id,
      ...body,
    });
    return { data: created, status: 201 };
  },
);

/**
 * @swagger
 * /api/v1/projects/{id}/expenses:
 *   get:
 *     tags:
 *       - projects
 *     summary: List project expenses
 *     description: |
 *       **Auth:** `requirePermission("project.costs")`
 *   post:
 *     tags:
 *       - projects
 *     summary: Create a project expense
 *     description: |
 *       **Auth:** `requirePermission("project.costs")`
 */
