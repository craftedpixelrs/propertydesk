import { z } from "zod";

import { apiHandler } from "@/lib/api/handler";
import { DomainErrors } from "@/lib/errors";
import { enforceRateLimit } from "@/server/rate-limit/enforce";
import { uploadSalePortalProof } from "@/server/services/sharing/sale-portal.service";
import { resolveUploadMime } from "@/lib/uploads/mime";

const paramsSchema = z.object({ token: z.string().min(8).max(80) });

const ALLOWED = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

export const POST = apiHandler({ paramsSchema }, async ({ req, params }) => {
  enforceRateLimit({
    req,
    scope: "public.sale.proof",
    callerId: params.token,
    options: { windowMs: 60_000, max: 8 },
  });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw DomainErrors.badRequest("Datoteka je obavezna.");
  const mimeType = resolveUploadMime(file.name, file.type);
  if (!ALLOWED.has(mimeType)) {
    throw DomainErrors.badRequest("Dozvoljeni su PDF, JPG, PNG i WebP.");
  }

  const doc = await uploadSalePortalProof({
    token: params.token,
    fileName: file.name,
    mimeType,
    buffer: Buffer.from(await file.arrayBuffer()),
  });
  return { data: { id: doc.id }, status: 201 };
});
