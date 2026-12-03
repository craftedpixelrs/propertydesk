import "server-only";
import { randomBytes } from "node:crypto";

import { APP_URL } from "@/lib/constants/app";
import { documentShareExpiry, documentShareStatus } from "@/lib/documents/document-share";
import { DomainErrors } from "@/lib/errors";
import { recordAudit } from "@/server/audit/audit";
import { sendEmail } from "@/server/auth/email";
import { prisma } from "@/server/db/prisma";
import { documentShareEmail } from "@/server/email/templates";
import { storage } from "@/server/storage";

const SHARE_FILE_URL_SECONDS = 300;

export function contentDisposition(name: string) {
  const cleaned = name.replace(/[\r\n"]/g, "_").slice(0, 180);
  const ascii = cleaned.replace(/[^\x20-\x7E]/g, "_") || "dokument";
  return `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(cleaned)}`;
}

export async function listDocumentShareRecipients(organizationId: string) {
  const members = await prisma.member.findMany({
    where: {
      organizationId,
      user: { deactivatedAt: null, banned: { not: true } },
    },
    select: { user: { select: { id: true, name: true, email: true } } },
    orderBy: { user: { name: "asc" } },
  });
  return members.map((member) => member.user);
}

export async function listDocumentShares(input: { organizationId: string; documentId: string }) {
  const doc = await prisma.document.findFirst({
    where: { id: input.documentId, organizationId: input.organizationId, deletedAt: null },
    select: { id: true },
  });
  if (!doc) throw DomainErrors.notFound("Dokument");
  const rows = await prisma.documentShare.findMany({
    where: { organizationId: input.organizationId, documentId: doc.id },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: {
      id: true,
      recipientName: true,
      recipientEmail: true,
      expiresAt: true,
      revokedAt: true,
      lastOpenedAt: true,
      createdAt: true,
    },
  });
  return rows;
}

export async function sendDocumentShare(input: {
  organizationId: string;
  actorUserId: string;
  documentId: string;
  recipientUserId: string;
  permanent: boolean;
}) {
  const doc = await prisma.document.findFirst({
    where: { id: input.documentId, organizationId: input.organizationId, deletedAt: null },
    select: { id: true, originalFileName: true },
  });
  if (!doc) throw DomainErrors.notFound("Dokument");

  const [member, sender] = await Promise.all([
    prisma.member.findFirst({
      where: {
        organizationId: input.organizationId,
        userId: input.recipientUserId,
        user: { deactivatedAt: null, banned: { not: true } },
      },
      select: { user: { select: { id: true, name: true, email: true } } },
    }),
    prisma.user.findUnique({
      where: { id: input.actorUserId },
      select: { name: true },
    }),
  ]);
  if (!member) throw DomainErrors.forbidden("Primaoc mora biti aktivan član tima.");

  const expiresAt = documentShareExpiry(input.permanent);
  const share = await prisma.documentShare.create({
    data: {
      organizationId: input.organizationId,
      documentId: doc.id,
      token: randomBytes(24).toString("base64url"),
      recipientUserId: member.user.id,
      recipientEmail: member.user.email,
      recipientName: member.user.name,
      createdByUserId: input.actorUserId,
      expiresAt,
    },
  });

  const url = `${APP_URL.replace(/\/$/, "")}/d/${share.token}`;
  const email = documentShareEmail({
    recipientName: member.user.name,
    senderName: sender?.name?.trim() || "Kolega",
    fileName: doc.originalFileName,
    url,
    expiresAt,
  });
  try {
    await sendEmail({ ...email, to: member.user.email });
  } catch {
    await prisma.documentShare.delete({ where: { id: share.id } });
    throw DomainErrors.invalidState("Mejl nije poslat. Link nije ostao aktivan.");
  }

  await recordAudit({
    action: "document.shared",
    entityType: "DocumentShare",
    entityId: share.id,
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    newValues: {
      documentId: doc.id,
      fileName: doc.originalFileName,
      recipientEmail: member.user.email,
      expiresAt: expiresAt?.toISOString() ?? null,
    },
  });

  return {
    id: share.id,
    recipientName: share.recipientName,
    recipientEmail: share.recipientEmail,
    expiresAt: share.expiresAt,
    revokedAt: share.revokedAt,
    lastOpenedAt: share.lastOpenedAt,
    createdAt: share.createdAt,
  };
}

export async function revokeDocumentShare(input: {
  organizationId: string;
  actorUserId: string;
  documentId: string;
  shareId: string;
}) {
  const share = await prisma.documentShare.findFirst({
    where: {
      id: input.shareId,
      documentId: input.documentId,
      organizationId: input.organizationId,
      revokedAt: null,
    },
  });
  if (!share) throw DomainErrors.notFound("Link");
  const revokedAt = new Date();
  await prisma.documentShare.update({
    where: { id: share.id },
    data: { revokedAt },
  });
  await recordAudit({
    action: "document.share_revoked",
    entityType: "DocumentShare",
    entityId: share.id,
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    newValues: { documentId: share.documentId, recipientEmail: share.recipientEmail },
  });
  return { id: share.id, revokedAt };
}

export async function openDocumentShare(token: string) {
  if (!token || token.length > 80) return { ok: false as const, reason: "invalid" as const };
  const share = await prisma.documentShare.findUnique({
    where: { token },
    include: { document: true },
  });
  if (!share || share.document.deletedAt || share.document.storagePurgedAt) {
    return { ok: false as const, reason: "invalid" as const };
  }
  const status = documentShareStatus(share);
  if (status !== "active") return { ok: false as const, reason: status };
  const url = await storage().getSignedUrl(
    share.document.storageKey,
    SHARE_FILE_URL_SECONDS,
    contentDisposition(share.document.originalFileName),
  );
  await prisma.documentShare.update({
    where: { id: share.id },
    data: { lastOpenedAt: new Date() },
  });
  return { ok: true as const, url, document: share.document };
}
