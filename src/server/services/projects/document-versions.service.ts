import "server-only";

import { prisma } from "@/server/db/prisma";
import { DomainErrors } from "@/lib/errors";

export interface AddDocumentVersionArgs {
  organizationId: string;
  documentId: string;
  fileName: string;
  originalFileName: string;
  mimeType: string;
  size: number;
  storageKey: string;
  encryptedDek?: string;
  uploadedByUserId?: string;
  uploadNote?: string;
}

/**
 * Dodaje novu verziju dokumenta (append-only).
 *
 * Verzija se automatski dobija kao `max(version) + 1`. Prvi upload
 * dokumenta ne mora da napravi `DocumentVersion` red — original
 * ostaje u tabeli `document`. Verzioni red se dodaje tek pri
 * zameni fajla novom verzijom, i taj red čuva stari sadržaj.
 */
export async function addDocumentVersion(args: AddDocumentVersionArgs): Promise<string> {
  const doc = await prisma.document.findUnique({
    where: { id: args.documentId },
    select: { organizationId: true, deletedAt: true },
  });
  if (!doc) throw DomainErrors.notFound("Dokument");
  if (doc.organizationId !== args.organizationId) {
    throw DomainErrors.forbidden("Dokument ne pripada ovoj organizaciji.");
  }
  if (doc.deletedAt) {
    throw DomainErrors.invalidState("Dokument je obrisan.");
  }

  return prisma.$transaction(async (tx) => {
    const last = await tx.documentVersion.findFirst({
      where: { documentId: args.documentId },
      orderBy: { version: "desc" },
      select: { version: true },
    });
    const nextVersion = (last?.version ?? 0) + 1;
    const row = await tx.documentVersion.create({
      data: {
        organizationId: args.organizationId,
        documentId: args.documentId,
        version: nextVersion,
        fileName: args.fileName,
        originalFileName: args.originalFileName,
        mimeType: args.mimeType,
        size: args.size,
        storageKey: args.storageKey,
        encryptedDek: args.encryptedDek ?? null,
        uploadedByUserId: args.uploadedByUserId ?? null,
        uploadNote: args.uploadNote ?? null,
      },
    });
    return row.id;
  });
}

export async function listDocumentVersions(args: {
  organizationId: string;
  documentId: string;
}) {
  return prisma.documentVersion.findMany({
    where: {
      organizationId: args.organizationId,
      documentId: args.documentId,
    },
    orderBy: { version: "desc" },
    include: {
      uploadedByUser: { select: { id: true, name: true, email: true } },
    },
  });
}
