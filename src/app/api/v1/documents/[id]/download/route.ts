import { z } from "zod";
import { NextResponse } from "next/server";

import { apiHandler } from "@/lib/api/handler";
import { requirePermission } from "@/server/permissions/require";
import { getSignedDownloadUrl } from "@/server/services/documents.service";
import { readDocumentBytes, isEncryptedDocument } from "@/server/documents/body-io";

const paramsSchema = z.object({ id: z.string().min(1) });

export const GET = apiHandler({ paramsSchema }, async ({ params }) => {
  const ctx = await requirePermission("document.read");
  const orgType = ctx.isSuperAdmin ? "PLATFORM" : (ctx.organization.organizationType ?? "INVESTOR");
  const { doc, url } = await getSignedDownloadUrl({
    actor: {
      organizationId: ctx.organization.organizationId,
      organizationType: orgType,
      userId: ctx.session.user.id,
    },
    documentId: params.id,
  });

  // Lokalna storage nema signed URL, i enkriptovani dokumenti ne mogu
  // da se posluze preko direct-S3 redirekta (browser bi dobio ciphertext).
  // U oba slucaja stream-amo kroz ovu rutu i, ako je potrebno, dekriptujemo.
  if (url.startsWith("local:") || isEncryptedDocument(doc)) {
    const buffer = await readDocumentBytes(doc);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "content-type": doc.mimeType,
        "content-disposition": `inline; filename="${encodeURIComponent(doc.originalFileName)}"`,
        "cache-control": "private, max-age=60",
      },
    });
  }

  // S3 (and other remote providers) return a time-limited signed URL.
  // Gallery <img> and document <a href> need a real file, not JSON -
  // redirect so the browser loads bytes from the bucket.
  return NextResponse.redirect(url, 302);
});

/**
 * @swagger
 * /api/v1/documents/{id}/download:
 *   get:
 *     tags:
 *       - documents
 *     summary: List / read documents
 *     description: |
 *       **Auth:** `requirePermission("document.read")`
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       "200":
 *         description: |
 *           OK
 *       "401":
 *         $ref: "#/components/responses/Unauthenticated"
 *       "403":
 *         $ref: "#/components/responses/Forbidden"
 */
