import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  moduleOutboxEvent: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    groupBy: vi.fn(),
  },
}));

vi.mock("@/server/db/prisma", () => ({ prisma: prismaMock }));

import {
  publishEvent,
  drainOutbox,
  reconcileAfterReactivation,
} from "./outbox.service";
import {
  registerHandler,
  __resetHandlerRegistryForTests,
} from "./handler-registry";

beforeEach(() => {
  vi.clearAllMocks();
  __resetHandlerRegistryForTests();
});

afterEach(() => {
  __resetHandlerRegistryForTests();
});

describe("publishEvent", () => {
  test("upisuje novi događaj", async () => {
    prismaMock.moduleOutboxEvent.create.mockResolvedValueOnce({ id: "e1" });
    const result = await publishEvent({
      organizationId: "org1",
      idempotencyKey: "sale.created:s1",
      contract: "sales-to-finance:payment-recorded",
      fromModuleId: "sales",
      toModuleId: "finance",
      payload: { amount: "100.00" },
    });
    expect(result).toEqual({ id: "e1", deduplicated: false });
  });

  test("vraća postojeći red kod duplog idempotencyKey-a (P2002)", async () => {
    const err = new Error("unique") as Error & { code: string };
    err.code = "P2002";
    prismaMock.moduleOutboxEvent.create.mockRejectedValueOnce(err);
    prismaMock.moduleOutboxEvent.findUnique.mockResolvedValueOnce({ id: "e_existing" });

    const result = await publishEvent({
      organizationId: "org1",
      idempotencyKey: "sale.created:s1",
      contract: "sales-to-finance:payment-recorded",
      fromModuleId: "sales",
      toModuleId: "finance",
    });
    expect(result).toEqual({ id: "e_existing", deduplicated: true });
  });
});

describe("drainOutbox", () => {
  test("SKIPPED za ugovor bez registrovanog handler-a", async () => {
    prismaMock.moduleOutboxEvent.findMany.mockResolvedValueOnce([
      {
        id: "e1",
        contract: "unknown-contract",
        organizationId: "org1",
        idempotencyKey: "key1",
        aggregateType: null,
        aggregateId: null,
        payload: {},
        metadata: {},
        attempts: 0,
        maxAttempts: 10,
        nextAttemptAt: new Date(),
      },
    ]);

    const result = await drainOutbox();
    expect(result).toMatchObject({ processed: 1, skipped: 1 });
    expect(prismaMock.moduleOutboxEvent.update).toHaveBeenCalledWith({
      where: { id: "e1" },
      data: expect.objectContaining({ status: "SKIPPED" }),
    });
  });

  test("DELIVERED kad handler uspe", async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    registerHandler("ok-contract", handler);
    prismaMock.moduleOutboxEvent.findMany.mockResolvedValueOnce([
      {
        id: "e2",
        contract: "ok-contract",
        organizationId: "org1",
        idempotencyKey: "key2",
        aggregateType: null,
        aggregateId: null,
        payload: { foo: "bar" },
        metadata: {},
        attempts: 0,
        maxAttempts: 10,
        nextAttemptAt: new Date(),
      },
    ]);

    const result = await drainOutbox();
    expect(result).toMatchObject({ processed: 1, delivered: 1 });
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: "org1",
        payload: { foo: "bar" },
      }),
    );
    expect(prismaMock.moduleOutboxEvent.update).toHaveBeenCalledWith({
      where: { id: "e2" },
      data: expect.objectContaining({ status: "DELIVERED" }),
    });
  });

  test("retry sa exponential backoff kad handler padne", async () => {
    registerHandler("failing-contract", async () => {
      throw new Error("temp error");
    });
    prismaMock.moduleOutboxEvent.findMany.mockResolvedValueOnce([
      {
        id: "e3",
        contract: "failing-contract",
        organizationId: "org1",
        idempotencyKey: "key3",
        aggregateType: null,
        aggregateId: null,
        payload: {},
        metadata: {},
        attempts: 0,
        maxAttempts: 10,
        nextAttemptAt: new Date(),
      },
    ]);

    const result = await drainOutbox();
    expect(result).toMatchObject({ processed: 1, delivered: 0, failed: 0 });
    const call = prismaMock.moduleOutboxEvent.update.mock.calls[0]![0] as {
      data: { status: string; attempts: number };
    };
    expect(call.data.status).toBe("PENDING");
    expect(call.data.attempts).toBe(1);
  });

  test("FAILED trajno kad se dostignu maxAttempts", async () => {
    registerHandler("permanent-fail", async () => {
      throw new Error("still failing");
    });
    prismaMock.moduleOutboxEvent.findMany.mockResolvedValueOnce([
      {
        id: "e4",
        contract: "permanent-fail",
        organizationId: "org1",
        idempotencyKey: "key4",
        aggregateType: null,
        aggregateId: null,
        payload: {},
        metadata: {},
        attempts: 9,
        maxAttempts: 10,
        nextAttemptAt: new Date(),
      },
    ]);

    const result = await drainOutbox();
    expect(result).toMatchObject({ failed: 1 });
    const call = prismaMock.moduleOutboxEvent.update.mock.calls[0]![0] as {
      data: { status: string; attempts: number };
    };
    expect(call.data.status).toBe("FAILED");
    expect(call.data.attempts).toBe(10);
  });
});

describe("reconcileAfterReactivation", () => {
  test("vraća SKIPPED događaje za targetModul u PENDING", async () => {
    prismaMock.moduleOutboxEvent.updateMany.mockResolvedValueOnce({ count: 3 });
    const result = await reconcileAfterReactivation({
      organizationId: "org1",
      moduleId: "finance",
    });
    expect(result).toEqual({ requeued: 3 });
    expect(prismaMock.moduleOutboxEvent.updateMany).toHaveBeenCalledWith({
      where: {
        organizationId: "org1",
        toModuleId: "finance",
        status: "SKIPPED",
      },
      data: expect.objectContaining({
        status: "PENDING",
        lastError: null,
      }),
    });
  });
});
