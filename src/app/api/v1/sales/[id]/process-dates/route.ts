import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { DomainErrors } from "@/lib/errors";
import { requirePermission } from "@/server/permissions/require";
import { updateSaleProcessDates } from "@/server/services/sales/sales.service";

const paramsSchema = z.object({ id: z.string().min(1) });

const bodySchema = z.object({
  creditDocsSentAt: z.string().max(40).optional().nullable(),
  clauseIssuedAt: z.string().max(40).optional().nullable(),
});

function parseDateField(value: string | null | undefined, field: string): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw DomainErrors.validation(`Neispravan ${field}.`);
  }
  return date;
}

export const PATCH = apiHandler({ paramsSchema, bodySchema }, async ({ params, body }) => {
  const ctx = await requirePermission("sale.manage");
  const data = await updateSaleProcessDates({
    organizationId: ctx.organization.organizationId,
    actorUserId: ctx.session.user.id,
    saleId: params.id,
    creditDocsSentAt: parseDateField(body.creditDocsSentAt, "datum kreditne dokumentacije"),
    clauseIssuedAt: parseDateField(body.clauseIssuedAt, "datum izdavanja klauzule"),
  });
  return { data };
});

/**
 * @swagger
 * /api/v1/sales/{id}/process-dates:
 *   patch:
 *     tags:
 *       - sales
 *     summary: Update sale process dates (credit docs, clause)
 *     description: |
 *       **Auth:** `requirePermission("sale.manage")`
 */
