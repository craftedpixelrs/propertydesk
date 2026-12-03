import "server-only";

import { Prisma } from "@prisma/client";

import { DomainErrors } from "@/lib/errors";
import { recordAudit } from "@/server/audit/audit";
import { sendEmail, type EmailMessage } from "@/server/auth/email";
import { prisma } from "@/server/db/prisma";

export const MESSAGE_TEMPLATE_KEYS = [
  "installment_reminder",
  "payment_receipt",
  "payment_reversal",
  "reservation_expiring",
] as const;

export const NOTICE_CHANNELS = ["EMAIL", "VIBER"] as const;
export type NoticeChannel = (typeof NOTICE_CHANNELS)[number];

const STALE_SEND_MS = 5 * 60 * 1000;

export type MessageTemplateKey = (typeof MESSAGE_TEMPLATE_KEYS)[number];

export async function listMessageTemplates(organizationId: string) {
  const rows = await prisma.orgMessageTemplate.findMany({
    where: { organizationId },
    select: { key: true, body: true },
  });
  const byKey = new Map(rows.map((row) => [row.key, row.body]));
  return MESSAGE_TEMPLATE_KEYS.map((key) => ({
    key,
    body: byKey.get(key) ?? "",
  }));
}

export async function saveMessageTemplates(input: {
  organizationId: string;
  actorUserId: string;
  templates: Array<{ key: MessageTemplateKey; body: string }>;
}) {
  for (const template of input.templates) {
    const body = template.body.trim().slice(0, 2000);
    if (!body) {
      await prisma.orgMessageTemplate.deleteMany({
        where: { organizationId: input.organizationId, key: template.key },
      });
      continue;
    }
    await prisma.orgMessageTemplate.upsert({
      where: {
        organizationId_key: {
          organizationId: input.organizationId,
          key: template.key,
        },
      },
      create: {
        organizationId: input.organizationId,
        key: template.key,
        body,
      },
      update: { body },
    });
  }
  await recordAudit({
    action: "organization.message_templates_saved",
    entityType: "Organization",
    entityId: input.organizationId,
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
  });
}

export async function messageExtra(
  organizationId: string,
  key: MessageTemplateKey,
): Promise<string | null> {
  const row = await prisma.orgMessageTemplate.findUnique({
    where: { organizationId_key: { organizationId, key } },
    select: { body: true },
  });
  const body = row?.body.trim();
  return body ? body : null;
}

export interface BuyerNoticeSnapshot {
  entityId: string;
  kind: string;
  channel: string;
  status: string;
  deliveryStatus: string | null;
  error: string | null;
}

export async function listNoticesForEntities(
  organizationId: string,
  entityIds: string[],
): Promise<BuyerNoticeSnapshot[]> {
  if (entityIds.length === 0) return [];
  return prisma.buyerNotice.findMany({
    where: { organizationId, entityId: { in: entityIds } },
    select: {
      entityId: true,
      kind: true,
      channel: true,
      status: true,
      deliveryStatus: true,
      error: true,
    },
  });
}

/**
 * One attempt per (kind, entity, channel). A row already marked SENT is
 * left alone. FAILED, or SENDING older than five minutes, is tried again.
 */
export async function sendBuyerNoticeOnce(input: {
  organizationId: string;
  buyerId: string;
  kind: string;
  entityId: string;
  channel?: NoticeChannel;
  email?: string | null;
  destination?: string | null;
  message?: EmailMessage;
  deliver?: () => Promise<{ providerMessageId?: string | null } | void>;
}): Promise<boolean> {
  const channel = input.channel ?? "EMAIL";
  const destination = (input.destination ?? input.email)?.trim();
  if (!destination) return false;
  const deliver =
    input.deliver ??
    (input.message
      ? async () => {
          await sendEmail({ ...input.message!, to: destination });
        }
      : null);
  if (!deliver) return false;

  const unique = {
    kind_entityId_channel: {
      kind: input.kind,
      entityId: input.entityId,
      channel,
    },
  };
  const existing = await prisma.buyerNotice.findUnique({ where: unique });
  if (existing?.status === "SENT") return false;
  if (
    existing?.status === "SENDING" &&
    Date.now() - existing.sentAt.getTime() < STALE_SEND_MS
  ) {
    return false;
  }

  if (existing) {
    const claimed = await prisma.buyerNotice.updateMany({
      where: { id: existing.id, status: { not: "SENT" } },
      data: { status: "SENDING", error: null, sentAt: new Date() },
    });
    if (claimed.count === 0) return false;
  } else {
    try {
      await prisma.buyerNotice.create({
        data: {
          organizationId: input.organizationId,
          buyerId: input.buyerId,
          kind: input.kind,
          entityId: input.entityId,
          channel,
          status: "SENDING",
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        return false;
      }
      throw err;
    }
  }

  try {
    const result = await deliver();
    const providerMessageId =
      result && typeof result === "object" ? (result.providerMessageId ?? null) : null;
    await prisma.buyerNotice.update({
      where: unique,
      data: {
        status: "SENT",
        error: null,
        providerMessageId,
        sentAt: new Date(),
      },
    });
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Slanje nije uspelo.";
    await prisma.buyerNotice.updateMany({
      where: unique.kind_entityId_channel,
      data: { status: "FAILED", error: message.slice(0, 300) },
    });
    throw err;
  }
}

export function assertTemplateKey(key: string): MessageTemplateKey {
  if ((MESSAGE_TEMPLATE_KEYS as readonly string[]).includes(key)) {
    return key as MessageTemplateKey;
  }
  throw DomainErrors.badRequest("Nepoznat šablon pisma.");
}
