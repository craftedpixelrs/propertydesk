import "server-only";

import type { OutboxEventStatus, Prisma, PrismaClient } from "@prisma/client";

import { prisma } from "@/server/db/prisma";
import { logger } from "@/server/logger";
import { DomainErrors } from "@/lib/errors";

import { resolveHandler } from "./handler-registry";

type TxLike = Prisma.TransactionClient | PrismaClient;

export interface PublishEventArgs {
  organizationId: string;
  /** Deterministički ključ. Dva poziva sa istim ključem → jedan red. */
  idempotencyKey: string;
  contract: string;
  fromModuleId: string;
  toModuleId: string;
  aggregateType?: string;
  aggregateId?: string;
  payload?: Prisma.InputJsonValue;
  metadata?: Prisma.InputJsonValue;
  /** Odloži prvi pokušaj (default: now()). */
  scheduledFor?: Date;
  maxAttempts?: number;
  tx?: TxLike;
}

/**
 * Upisuje događaj u outbox. Nikad ne izvršava handler sinhrono —
 * `drainOutbox()` ga pokupi i izvrši. To znači da pozivalac ne čeka
 * na odgovor i ne mora da brine o retry logici.
 *
 * Idempotencija: `idempotencyKey` je `UNIQUE` kolona. Drugi poziv sa
 * istim ključem vraća postojeći red i ne dodaje nove pokušaje.
 */
export async function publishEvent(args: PublishEventArgs): Promise<{
  id: string;
  deduplicated: boolean;
}> {
  const client: TxLike = args.tx ?? prisma;
  try {
    const row = await client.moduleOutboxEvent.create({
      data: {
        organizationId: args.organizationId,
        idempotencyKey: args.idempotencyKey,
        contract: args.contract,
        fromModuleId: args.fromModuleId,
        toModuleId: args.toModuleId,
        aggregateType: args.aggregateType ?? null,
        aggregateId: args.aggregateId ?? null,
        payload: args.payload ?? {},
        metadata: args.metadata ?? {},
        nextAttemptAt: args.scheduledFor ?? new Date(),
        maxAttempts: args.maxAttempts ?? 10,
      },
      select: { id: true },
    });
    return { id: row.id, deduplicated: false };
  } catch (err) {
    if ((err as { code?: string }).code === "P2002") {
      // Isti idempotencyKey — vrati postojeći.
      const existing = await client.moduleOutboxEvent.findUnique({
        where: { idempotencyKey: args.idempotencyKey },
        select: { id: true },
      });
      if (existing) return { id: existing.id, deduplicated: true };
    }
    throw err;
  }
}

export interface DrainOutboxOptions {
  /** Maksimalan broj događaja po pozivu. Default 25. */
  batchSize?: number;
  /** Filter po organizaciji (podrazumevano: sve). */
  organizationId?: string;
}

export interface DrainResult {
  processed: number;
  delivered: number;
  failed: number;
  skipped: number;
}

/**
 * Jedan prolaz kroz outbox: povlači do `batchSize` PENDING događaja
 * čiji je `nextAttemptAt <= now` i pokreće odgovarajući handler.
 *
 * Napomena: ovo je sinhroni "worker-style" kod koji se poziva iz
 * cron-a (`/api/cron/drain-outbox`) ili ručno iz Super Admin
 * Integration panela. U Fazi 10 može se preseliti u BullMQ.
 */
export async function drainOutbox(opts: DrainOutboxOptions = {}): Promise<DrainResult> {
  const batchSize = opts.batchSize ?? 25;
  const result: DrainResult = { processed: 0, delivered: 0, failed: 0, skipped: 0 };

  const now = new Date();
  const events = await prisma.moduleOutboxEvent.findMany({
    where: {
      status: "PENDING",
      nextAttemptAt: { lte: now },
      ...(opts.organizationId ? { organizationId: opts.organizationId } : {}),
    },
    orderBy: { nextAttemptAt: "asc" },
    take: batchSize,
  });

  for (const event of events) {
    result.processed += 1;
    const handler = resolveHandler(event.contract);

    if (!handler) {
      logger.warn("outbox.handler_missing", {
        action: "drain_outbox",
        contract: event.contract,
        eventId: event.id,
      });
      await prisma.moduleOutboxEvent.update({
        where: { id: event.id },
        data: {
          status: "SKIPPED",
          lastError: `Handler za ugovor "${event.contract}" nije registrovan.`,
          updatedAt: new Date(),
        },
      });
      result.skipped += 1;
      continue;
    }

    try {
      await handler({
        organizationId: event.organizationId,
        idempotencyKey: event.idempotencyKey,
        contract: event.contract,
        aggregateType: event.aggregateType,
        aggregateId: event.aggregateId,
        payload: event.payload as Record<string, unknown>,
        metadata: event.metadata as Record<string, unknown>,
      });
      await prisma.moduleOutboxEvent.update({
        where: { id: event.id },
        data: {
          status: "DELIVERED",
          deliveredAt: new Date(),
          lastError: null,
          attempts: { increment: 1 },
          updatedAt: new Date(),
        },
      });
      result.delivered += 1;
    } catch (err) {
      const attempts = event.attempts + 1;
      const isTerminal = attempts >= event.maxAttempts;
      const nextStatus: OutboxEventStatus = isTerminal ? "FAILED" : "PENDING";
      const nextAttemptAt = isTerminal ? event.nextAttemptAt : exponentialBackoff(attempts);
      await prisma.moduleOutboxEvent.update({
        where: { id: event.id },
        data: {
          status: nextStatus,
          attempts,
          nextAttemptAt,
          lastError: (err as Error).message.slice(0, 2000),
          updatedAt: new Date(),
        },
      });
      if (isTerminal) {
        result.failed += 1;
        logger.error("outbox.event_failed_permanently", {
          action: "drain_outbox",
          eventId: event.id,
          contract: event.contract,
          attempts,
        });
      } else {
        logger.warn("outbox.event_retry", {
          action: "drain_outbox",
          eventId: event.id,
          contract: event.contract,
          attempts,
          nextAttemptAt: nextAttemptAt.toISOString(),
        });
      }
    }
  }

  return result;
}

/**
 * Ručno vrati FAILED događaj u PENDING sa `nextAttemptAt = now`.
 * Koristi Super Admin UI da replay-uje posle ručne popravke.
 */
export async function requeueEvent(args: {
  organizationId: string;
  eventId: string;
  resetAttempts?: boolean;
}): Promise<void> {
  const event = await prisma.moduleOutboxEvent.findUnique({
    where: { id: args.eventId },
    select: { organizationId: true },
  });
  if (!event) throw DomainErrors.notFound("Događaj");
  if (event.organizationId !== args.organizationId) {
    throw DomainErrors.forbidden("Događaj ne pripada ovoj organizaciji.");
  }
  await prisma.moduleOutboxEvent.update({
    where: { id: args.eventId },
    data: {
      status: "PENDING",
      nextAttemptAt: new Date(),
      lastError: null,
      ...(args.resetAttempts ? { attempts: 0 } : {}),
    },
  });
}

/**
 * Agregirani sažetak za Super Admin panel.
 */
export async function outboxSummary(args: {
  organizationId: string;
}): Promise<
  Array<{
    contract: string;
    status: OutboxEventStatus;
    count: number;
  }>
> {
  const rows = await prisma.moduleOutboxEvent.groupBy({
    by: ["contract", "status"],
    where: { organizationId: args.organizationId },
    _count: { id: true },
    orderBy: [{ contract: "asc" }],
  });
  return rows.map((r) => ({
    contract: r.contract,
    status: r.status,
    count: r._count.id,
  }));
}

/**
 * Pozovi posle reaktivacije modula da outbox događaji koji su bili
 * SKIPPED (jer je handler bio u modulu koji je bio INACTIVE) ponovo
 * budu PENDING. Idempotentno.
 */
export async function reconcileAfterReactivation(args: {
  organizationId: string;
  moduleId: string;
}): Promise<{ requeued: number }> {
  const result = await prisma.moduleOutboxEvent.updateMany({
    where: {
      organizationId: args.organizationId,
      toModuleId: args.moduleId,
      status: "SKIPPED",
    },
    data: {
      status: "PENDING",
      nextAttemptAt: new Date(),
      lastError: null,
    },
  });
  if (result.count > 0) {
    logger.info("outbox.reconciled_after_reactivation", {
      action: "reconcile_after_reactivation",
      organizationId: args.organizationId,
      moduleId: args.moduleId,
      requeued: result.count,
    });
  }
  return { requeued: result.count };
}

function exponentialBackoff(attempts: number): Date {
  // 1min, 2min, 5min, 15min, 1h, 4h, 24h, 24h, 24h ...
  const schedule = [
    60, 120, 300, 900, 3600, 14_400, 86_400, 86_400, 86_400, 86_400,
  ];
  const seconds = schedule[Math.min(attempts, schedule.length - 1)] ?? 86_400;
  return new Date(Date.now() + seconds * 1000);
}
