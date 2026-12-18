import { NextResponse } from "next/server";
import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { enforceRateLimit } from "@/server/rate-limit/enforce";
import { resolveShareImage } from "@/server/services/sharing/share-links.service";
import { isEncryptedDocument, readDocumentBytes } from "@/server/documents/body-io";
import { storage } from "@/server/storage";

const paramsSchema = z.object({
  token: z.string().min(1).max(128),
  documentId: z.string().min(1).max(64),
});

/**
 * Token-scoped public image endpoint for the /p/[token] offer page.
 *
 * Access is anchored to the share-link's `(entityType, entityId)`
 * tuple - the token buys you exactly the images attached to that
 * entity, nothing else. Rate limited per IP to prevent scraping of
 * many document IDs for a single leaked token.
 */
export const GET = apiHandler({ paramsSchema }, async ({ req, params }) => {
  enforceRateLimit({
    req,
    scope: "public.share.image",
    callerId: `${params.token}:${params.documentId}`,
    options: { windowMs: 60_000, max: 120 },
  });

  const resolved = await resolveShareImage({
    token: params.token,
    documentId: params.documentId,
  });
  if (!resolved) {
    return new NextResponse("Not Found", { status: 404 });
  }

  const url = await storage().getSignedUrl(resolved.storageKey, 300);
  // Lokalni storage nema signed URL, i enkriptovane slike (teoretski
  // moguce ako je KYC slika deljena kroz share-link) ne mogu da
  // idu kroz S3 redirekt — stream-amo i dekriptujemo ovde.
  if (url.startsWith("local:") || isEncryptedDocument(resolved)) {
    const buffer = await readDocumentBytes(resolved);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "content-type": resolved.mimeType,
        "content-disposition": `inline; filename="${encodeURIComponent(resolved.fileName)}"`,
        "cache-control": "public, max-age=300",
      },
    });
  }
  return NextResponse.redirect(url, 302);
});

/**
 * @swagger
 * /api/public/share/{token}/image/{documentId}:
 *   get:
 *     tags:
 *       - public
 *     summary: List / read public
 *     description: |
 *       **Auth:** `javno + rate-limit (bez sesije)`
 *     security: []
 *     parameters:
 *       - in: path
 *         name: token
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: documentId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       "200":
 *         description: |
 *           OK
 */
