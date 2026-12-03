import "server-only";

import { randomBytes, timingSafeEqual } from "node:crypto";

import { DomainErrors } from "@/lib/errors";
import { normalizeViberPhone } from "@/lib/messaging/payment-notice";
import { recordAudit } from "@/server/audit/audit";
import { prisma } from "@/server/db/prisma";
import { appOrigin } from "@/server/http/app-origin";
import { decryptSecret, encryptSecret } from "@/server/security/secrets";
import { sendViberBusinessText } from "@/server/services/messaging/viber-client";

export interface ViberSettingsView {
  enabled: boolean;
  senderName: string;
  senderPhone: string;
  hasToken: boolean;
  webhookUrl: string | null;
}

export async function getViberSettings(organizationId: string): Promise<ViberSettingsView> {
  const row = await prisma.organizationViber.findUnique({
    where: { organizationId },
    select: {
      enabled: true,
      senderName: true,
      senderPhone: true,
      authTokenEncrypted: true,
      webhookSecretEncrypted: true,
    },
  });
  return {
    enabled: row?.enabled ?? false,
    senderName: row?.senderName ?? "",
    senderPhone: row?.senderPhone ?? "",
    hasToken: Boolean(row?.authTokenEncrypted),
    webhookUrl: webhookUrl(row?.webhookSecretEncrypted),
  };
}

/** Token for a live send. Null when the owner has Viber turned off. */
export async function loadViberSender(
  organizationId: string,
): Promise<{ token: string } | null> {
  const row = await prisma.organizationViber.findUnique({
    where: { organizationId },
    select: { enabled: true, authTokenEncrypted: true },
  });
  if (!row?.enabled || !row.authTokenEncrypted) return null;
  const token = decryptSecret(row.authTokenEncrypted);
  return token ? { token } : null;
}

export async function saveViberSettings(input: {
  organizationId: string;
  actorUserId: string;
  enabled: boolean;
  senderName: string;
  senderPhone: string;
  authToken?: string | null;
}) {
  await assertInvestor(input.organizationId);
  const senderName = input.senderName.trim().slice(0, 80);
  const senderPhone = input.senderPhone.trim().slice(0, 32);
  if (input.enabled && !senderName) {
    throw DomainErrors.badRequest("Unesite ime pošiljaoca.");
  }
  if (senderPhone && !normalizeViberPhone(senderPhone)) {
    throw DomainErrors.badRequest("Broj Viber naloga nije u međunarodnom obliku.");
  }
  const existing = await prisma.organizationViber.findUnique({
    where: { organizationId: input.organizationId },
    select: { authTokenEncrypted: true, webhookSecretEncrypted: true },
  });
  const tokenPlain = input.authToken?.trim();
  const tokenEncrypted = tokenPlain
    ? encryptSecret(tokenPlain)
    : (existing?.authTokenEncrypted ?? null);
  if (input.enabled && !tokenEncrypted) {
    throw DomainErrors.badRequest("Unesite token Viber Business naloga.");
  }
  let secretEncrypted = existing?.webhookSecretEncrypted ?? null;
  if (input.enabled && !secretEncrypted) {
    secretEncrypted = encryptSecret(randomBytes(24).toString("base64url"));
  }
  await prisma.organizationViber.upsert({
    where: { organizationId: input.organizationId },
    create: {
      organizationId: input.organizationId,
      enabled: input.enabled,
      senderName: senderName || null,
      senderPhone: senderPhone || null,
      authTokenEncrypted: tokenEncrypted,
      webhookSecretEncrypted: secretEncrypted,
    },
    update: {
      enabled: input.enabled,
      senderName: senderName || null,
      senderPhone: senderPhone || null,
      authTokenEncrypted: tokenEncrypted,
      webhookSecretEncrypted: secretEncrypted,
    },
  });
  await recordAudit({
    action: "organization.viber_updated",
    entityType: "Organization",
    entityId: input.organizationId,
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    newValues: { enabled: input.enabled, senderName: senderName || null },
  });
  return getViberSettings(input.organizationId);
}

export async function sendViberTest(input: {
  organizationId: string;
  actorUserId: string;
  phone: string;
}) {
  await assertInvestor(input.organizationId);
  const sender = await loadViberSender(input.organizationId);
  if (!sender) {
    throw DomainErrors.invalidState("Uključite Viber i sačuvajte token pre probe.");
  }
  const phone = normalizeViberPhone(input.phone);
  if (!phone) throw DomainErrors.badRequest("Broj za probu nije u međunarodnom obliku.");
  await sendViberBusinessText({
    token: sender.token,
    phone,
    text: "PropertyDesk proba: ovako stiže potvrda o knjiženju uplate.",
  });
  await recordAudit({
    action: "organization.viber_tested",
    entityType: "Organization",
    entityId: input.organizationId,
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    newValues: { phoneTail: phone.slice(-4) },
  });
}

/**
 * Delivery report from the Viber provider. The query token must match
 * the secret of the organization that owns this message id.
 */
export async function applyViberDelivery(input: {
  token: string | null;
  requestId: string | null;
  messageStatus: string | null;
}): Promise<"updated" | "ignored" | "rejected"> {
  if (!input.requestId || !input.token) return "rejected";
  const notice = await prisma.buyerNotice.findFirst({
    where: { providerMessageId: input.requestId, channel: "VIBER" },
    select: { id: true, organizationId: true, status: true },
  });
  if (!notice) return "ignored";
  const settings = await prisma.organizationViber.findUnique({
    where: { organizationId: notice.organizationId },
    select: { webhookSecretEncrypted: true },
  });
  const secret = settings?.webhookSecretEncrypted
    ? decryptSecret(settings.webhookSecretEncrypted)
    : null;
  if (!secret || !safeEqual(secret, input.token)) return "rejected";
  const delivery = (input.messageStatus ?? "").trim().slice(0, 40);
  if (!delivery) return "ignored";
  const failed = /fail|expire|reject|undeliver|error/i.test(delivery);
  await prisma.buyerNotice.update({
    where: { id: notice.id },
    data: {
      deliveryStatus: delivery,
      ...(failed
        ? { status: "FAILED", error: `Isporuka: ${delivery}`.slice(0, 300) }
        : {}),
    },
  });
  return "updated";
}

async function assertInvestor(organizationId: string) {
  const profile = await prisma.organizationProfile.findUnique({
    where: { organizationId },
    select: { type: true },
  });
  if (profile?.type !== "INVESTOR") {
    throw DomainErrors.forbidden("Viber obaveštenja podešava vlasnik investitora.");
  }
}

function webhookUrl(secretEncrypted: string | null | undefined): string | null {
  if (!secretEncrypted) return null;
  const secret = decryptSecret(secretEncrypted);
  if (!secret) return null;
  return `${appOrigin()}/api/webhooks/viber?token=${encodeURIComponent(secret)}`;
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
