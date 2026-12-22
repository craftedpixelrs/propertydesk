/**
 * Faza 11 — provera izolacije po `organizationId`-u u kritičnim servisima.
 *
 * Svi servisi koji čitaju i pišu moraju da ograniče upit po
 * `organizationId`. Nema globalnih fetch-ova koji preskaču tenant scope.
 * Ovaj test ne čita bazu — radi protiv mock-a i proverava da svaki
 * poziv sadrži `organizationId` u `where` klauzuli.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  moduleOutboxEvent: {
    create: vi.fn(),
    groupBy: vi.fn(),
    updateMany: vi.fn(),
  },
  projectBudget: {
    count: vi.fn(),
  },
  organizationSubscription: {
    findUnique: vi.fn(),
  },
  cashflowEntry: {
    create: vi.fn(),
    groupBy: vi.fn(),
    findMany: vi.fn(),
  },
}));

vi.mock("@/server/db/prisma", () => ({ prisma: prismaMock }));

import {
  publishEvent,
  outboxSummary,
  reconcileAfterReactivation,
} from "@/server/services/integrations/outbox.service";
import { recordCashflow, summarizeCashflow } from "@/server/services/finance/cashflow.service";
import { assertLimit } from "@/server/services/quotas.service";

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.resetAllMocks();
});

describe("Tenant isolation", () => {
  test("outbox.publishEvent uvek šalje organizationId u data", async () => {
    prismaMock.moduleOutboxEvent.create.mockResolvedValueOnce({ id: "e1" });
    await publishEvent({
      organizationId: "org1",
      idempotencyKey: "k",
      contract: "c",
      fromModuleId: "sales",
      toModuleId: "finance",
    });
    const call = prismaMock.moduleOutboxEvent.create.mock.calls[0]![0] as {
      data: { organizationId: string };
    };
    expect(call.data.organizationId).toBe("org1");
  });

  test("outbox.outboxSummary scope-uje po organizationId-u", async () => {
    prismaMock.moduleOutboxEvent.groupBy.mockResolvedValueOnce([]);
    await outboxSummary({ organizationId: "org1" });
    const call = prismaMock.moduleOutboxEvent.groupBy.mock.calls[0]![0] as {
      where: { organizationId: string };
    };
    expect(call.where.organizationId).toBe("org1");
  });

  test("outbox.reconcileAfterReactivation scope-uje po organizationId i moduleId", async () => {
    prismaMock.moduleOutboxEvent.updateMany.mockResolvedValueOnce({ count: 0 });
    await reconcileAfterReactivation({ organizationId: "org1", moduleId: "finance" });
    const call = prismaMock.moduleOutboxEvent.updateMany.mock.calls[0]![0] as {
      where: { organizationId: string; toModuleId: string; status: string };
    };
    expect(call.where.organizationId).toBe("org1");
    expect(call.where.toModuleId).toBe("finance");
    expect(call.where.status).toBe("SKIPPED");
  });

  test("cashflow.recordCashflow postavlja organizationId na novi red", async () => {
    prismaMock.cashflowEntry.create.mockResolvedValueOnce({ id: "cf1" });
    await recordCashflow({
      organizationId: "org1",
      kind: "ACTUAL",
      direction: "INFLOW",
      occurredAt: new Date(),
      amount: "100.00",
      currency: "EUR",
    });
    const call = prismaMock.cashflowEntry.create.mock.calls[0]![0] as {
      data: { organizationId: string };
    };
    expect(call.data.organizationId).toBe("org1");
  });

  test("cashflow.summarizeCashflow scope-uje po organizationId-u", async () => {
    prismaMock.cashflowEntry.groupBy.mockResolvedValueOnce([]);
    await summarizeCashflow({ organizationId: "org1" });
    const call = prismaMock.cashflowEntry.groupBy.mock.calls[0]![0] as {
      where: { organizationId: string };
    };
    expect(call.where.organizationId).toBe("org1");
  });

  test("quotas.assertLimit čita subscription po organizationId", async () => {
    prismaMock.organizationSubscription.findUnique.mockResolvedValueOnce(null);
    await assertLimit({
      organizationId: "org1",
      limitKey: "budgets",
      currentUsage: 0,
    });
    const call = prismaMock.organizationSubscription.findUnique.mock.calls[0]![0] as {
      where: { organizationId: string };
    };
    expect(call.where.organizationId).toBe("org1");
  });
});
