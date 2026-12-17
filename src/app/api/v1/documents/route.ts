import { z } from "zod";
import type { DocumentCategory, DocumentVisibility } from "@prisma/client";

import { apiHandler } from "@/lib/api/handler";
import { paginate } from "@/lib/api/query";
import { requirePermission } from "@/server/permissions/require";
import { listDocuments, uploadDocument } from "@/server/services/documents.service";
import { prisma } from "@/server/db/prisma";
import { assertStepPhaseEditable } from "@/server/services/projects/process.service";
import { DomainErrors } from "@/lib/errors";
import { resolveUploadMime } from "@/lib/uploads/mime";

const CATEGORIES = [
  "PROJECT",
  "UNIT",
  "BUYER",
  "RESERVATION",
  "SALE",
  "PAYMENT",
  "AGENCY",
  "COMMISSION",
  "INVOICE",
  "KYC",
  "OTHER",
  "BUILDING",
  "TICKET",
  "ASSEMBLY",
  "DUES",
] as const;
const VISIBILITIES = ["INTERNAL", "INVESTOR_TEAM", "AGENCY_SHARED", "BUYER_SHARED"] as const;
const RESIDENT_ENTITIES = ["ManagedBuilding", "ManagedUnit", "MaintenanceTicket", "Assembly"];

export const GET = apiHandler({}, async ({ query, searchParams }) => {
  const ctx = await requirePermission("document.read");
  const entityType = searchParams.get("entityType");
  const entityId = searchParams.get("entityId");
  if (!entityType || !entityId) {
    throw DomainErrors.badRequest("entityType i entityId su obavezni.");
  }
  const categoryRaw = searchParams.get("category");
  const category =
    categoryRaw && (CATEGORIES as readonly string[]).includes(categoryRaw)
      ? (categoryRaw as DocumentCategory)
      : undefined;
  // `excludeImages=1` mirrors PhotoGallery's imagesOnly flag from the
  // other direction. Used by the sale detail page to render only
  // Unit-attached non-image documents (photos live in the gallery).
  const excludeImages =
    searchParams.get("excludeImages") === "1" || searchParams.get("excludeImages") === "true";
  const { items, total } = await listDocuments({
    organizationId: ctx.organization.organizationId,
    entityType,
    entityId,
    category,
    excludeImages,
    page: query.page,
    pageSize: query.pageSize,
  });
  const { items: pageItems, pagination } = paginate(items, query.page, query.pageSize, total);
  return { data: pageItems, meta: { pagination } };
});

/**
 * Multipart upload endpoint.
 *
 * Expects fields:
 *   - file        (File)          - the document payload
 *   - category    (string)        - DocumentCategory
 *   - visibility  (string?)       - DocumentVisibility (defaults to INTERNAL)
 *   - entityType  (string)        - e.g. "Sale", "Unit"
 *   - entityId    (string)        - target entity id
 */
export const POST = apiHandler({}, async ({ req }) => {
  const ctx = await requirePermission("document.manage");
  const form = await req.formData().catch(() => null);
  if (!form) throw DomainErrors.badRequest("Neispravna forma.");

  const file = form.get("file");
  if (!(file instanceof File)) throw DomainErrors.badRequest("Datoteka je obavezna.");
  const category = String(form.get("category") ?? "");
  const entityType = String(form.get("entityType") ?? "");
  const entityId = String(form.get("entityId") ?? "");
  const visibilityRaw = String(form.get("visibility") ?? "INTERNAL");
  if (!(CATEGORIES as readonly string[]).includes(category)) {
    throw DomainErrors.badRequest("Nepoznata kategorija.");
  }
  if (!entityType || !entityId) {
    throw DomainErrors.badRequest("entityType i entityId su obavezni.");
  }

  // Dokument na koraku / stavki koraka može da se okači samo dok je
  // faza otvorena. Zatvorena (SUBMITTED / APPROVED / zaključana) faza
  // odbija upload sa FORBIDDEN porukom.
  if (entityType === "ProjectStep") {
    const step = await prisma.projectStep.findFirst({
      where: { id: entityId, organizationId: ctx.organization.organizationId },
      select: { id: true, projectId: true },
    });
    if (!step) throw DomainErrors.notFound("Korak");
    await assertStepPhaseEditable({
      organizationId: ctx.organization.organizationId,
      projectId: step.projectId,
      stepId: step.id,
    });
  } else if (entityType === "ProjectStepItem") {
    const item = await prisma.projectStepItem.findFirst({
      where: { id: entityId, organizationId: ctx.organization.organizationId },
      select: { id: true, stepId: true, step: { select: { projectId: true } } },
    });
    if (!item) throw DomainErrors.notFound("Stavka");
    await assertStepPhaseEditable({
      organizationId: ctx.organization.organizationId,
      projectId: item.step.projectId,
      stepId: item.stepId,
    });
  }
  let visibility: DocumentVisibility = "INTERNAL";
  if (visibilityRaw === "RESIDENT_SHARED") {
    if (!RESIDENT_ENTITIES.includes(entityType)) {
      throw DomainErrors.badRequest(
        "Stanarima se dele samo dokumenti zgrade, stana, kvara ili skupštine.",
      );
    }
    visibility = "RESIDENT_SHARED";
  } else if ((VISIBILITIES as readonly string[]).includes(visibilityRaw)) {
    visibility = visibilityRaw as DocumentVisibility;
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const doc = await uploadDocument({
    organizationId: ctx.organization.organizationId,
    actorUserId: ctx.session.user.id,
    category: category as DocumentCategory,
    entityType,
    entityId,
    visibility,
    fileName: file.name,
    mimeType: resolveUploadMime(file.name, file.type),
    buffer,
  });
  return { data: doc, status: 201 };
});

/**
 * @swagger
 * /api/v1/documents:
 *   get:
 *     tags:
 *       - documents
 *     summary: List / read documents
 *     description: |
 *       **Auth:** `requirePermission("document.read")`
 *     responses:
 *       "200":
 *         description: |
 *           OK
 *       "401":
 *         $ref: "#/components/responses/Unauthenticated"
 *       "403":
 *         $ref: "#/components/responses/Forbidden"
 *   post:
 *     tags:
 *       - documents
 *     summary: Create documents
 *     description: |
 *       **Auth:** `requirePermission("document.manage") + requirePermission("document.read")`
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             additionalProperties: true
 *     responses:
 *       "200":
 *         description: |
 *           OK
 *       "401":
 *         $ref: "#/components/responses/Unauthenticated"
 *       "403":
 *         $ref: "#/components/responses/Forbidden"
 */
