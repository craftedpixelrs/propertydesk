import "server-only";

import { recordCashflow } from "@/server/services/finance/cashflow.service";
import { logger } from "@/server/logger";

import { CONTRACTS } from "./contracts";
import { registerHandler, type OutboxHandlerContext } from "./handler-registry";

/**
 * Registar handler-a za ugovore iz `CONTRACTS`. Importuje se jednom na
 * startup-u aplikacije (`src/server/bootstrap.ts`) i Super Admin panel
 * može da pokaže koji ugovori imaju handler.
 *
 * Svi handleri su idempotentni — obično kroz
 * `upsert` ili `where { idempotencyKey }` provere pre upisa.
 */

let registered = false;

export function registerDefaultOutboxHandlers(): void {
  if (registered) return;
  registered = true;

  // sales → finance: nova uplata postaje cashflow INFLOW.
  registerHandler(CONTRACTS.SALES_PAYMENT_RECORDED, async (ctx) => {
    const payload = payloadAs<{
      amount: string;
      currency: string;
      paidAt: string;
      projectId?: string;
      categoryId?: string;
      paymentId: string;
    }>(ctx.payload, "SALES_PAYMENT_RECORDED");

    await recordCashflow({
      organizationId: ctx.organizationId,
      projectId: payload.projectId ?? undefined,
      kind: "ACTUAL",
      direction: "INFLOW",
      categoryId: payload.categoryId ?? undefined,
      occurredAt: new Date(payload.paidAt),
      amount: payload.amount,
      currency: payload.currency,
      description: `Payment ${payload.paymentId}`,
      sourceType: "payment",
      sourceId: payload.paymentId,
    });
  });

  // projects → finance: nova uplata izvođaču postaje cashflow OUTFLOW.
  registerHandler(CONTRACTS.PROJECTS_EXPENSE_RECORDED, async (ctx) => {
    const payload = payloadAs<{
      amount: string;
      currency: string;
      paidAt: string;
      projectId: string;
      categoryId?: string;
      paymentId: string;
    }>(ctx.payload, "PROJECTS_EXPENSE_RECORDED");

    await recordCashflow({
      organizationId: ctx.organizationId,
      projectId: payload.projectId,
      kind: "ACTUAL",
      direction: "OUTFLOW",
      categoryId: payload.categoryId ?? undefined,
      occurredAt: new Date(payload.paidAt),
      amount: payload.amount,
      currency: payload.currency,
      description: `Expense payment ${payload.paymentId}`,
      sourceType: "project_expense_payment",
      sourceId: payload.paymentId,
    });
  });

  // Ostali ugovori se evidentiraju bez business efekta — Faza 10 UI
  // reorganizacija i konkretni consumer kod dolaze kasnije.
  const stub = (name: string) => async (ctx: OutboxHandlerContext) => {
    logger.info("outbox.stub_handler_invoked", {
      action: "stub_handler",
      contract: name,
      organizationId: ctx.organizationId,
      aggregateId: ctx.aggregateId,
    });
  };

  registerHandler(CONTRACTS.SALES_SALE_CREATED, stub(CONTRACTS.SALES_SALE_CREATED));
  registerHandler(
    CONTRACTS.PROJECTS_PHASE_APPROVED,
    stub(CONTRACTS.PROJECTS_PHASE_APPROVED),
  );
  registerHandler(
    CONTRACTS.SALES_UNIT_HANDOVER,
    stub(CONTRACTS.SALES_UNIT_HANDOVER),
  );
}

function payloadAs<T>(payload: Record<string, unknown>, name: string): T {
  if (!payload || typeof payload !== "object") {
    throw new Error(`Outbox handler "${name}" je dobio prazan payload.`);
  }
  return payload as T;
}
