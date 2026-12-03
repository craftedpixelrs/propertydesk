import Link from "next/link";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadUserContext, requireTenantPage } from "@/server/auth/context";
import { prisma } from "@/server/db/prisma";
import { formatDate } from "@/lib/formatters";
import { DocumentLibraryFilters } from "@/features/documents/document-library-filters";
import { DocumentUploader } from "@/features/documents/document-uploader";
import { ShareDocumentButton } from "@/features/documents/share-document-button";
import { createT, type TranslationKey } from "@/lib/i18n";
import { listDocumentShareRecipients } from "@/server/services/documents/document-share.service";
import {
  DOCUMENT_LIBRARY_CATEGORIES,
  buyerDisplayName,
  documentLibraryScope,
  documentSubjects,
  libraryCategory,
} from "@/server/services/documents/document-library";

export const dynamic = "force-dynamic";

const BROWSE_LIMIT = 50;
const SEARCH_LIMIT = 100;

interface PageProps {
  searchParams: Promise<{
    q?: string;
    dokument?: string;
    projekat?: string;
    jedinica?: string;
    kupac?: string;
    kategorija?: string;
  }>;
}

export default async function DokumentiPage({ searchParams }: PageProps) {
  const ctx = await loadUserContext();
  requireTenantPage(ctx, { permission: "document.read" });
  const t = createT(ctx.user.locale);
  const query = await searchParams;
  const name = (query.q ?? "").trim().slice(0, 120);
  const documentId = (query.dokument ?? "").trim().slice(0, 64);
  const projectId = (query.projekat ?? "").trim().slice(0, 64);
  const unitId = (query.jedinica ?? "").trim().slice(0, 64);
  const buyerId = (query.kupac ?? "").trim().slice(0, 64);
  const category = libraryCategory(query.kategorija);
  const pinned = documentId.length > 0;
  const filtered = Boolean(name || projectId || unitId || buyerId || category);
  const organizationId = ctx.activeOrganization.id;

  const [scope, projects, units, buyers] = await Promise.all([
    documentLibraryScope({ organizationId, projectId, unitId, buyerId }),
    prisma.project.findMany({
      where: { organizationId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.unit.findMany({
      where: { organizationId },
      select: { id: true, code: true, projectId: true, project: { select: { name: true } } },
      orderBy: [{ project: { name: "asc" } }, { code: "asc" }],
    }),
    prisma.buyer.findMany({
      where: { organizationId, anonymizedAt: null },
      select: { id: true, firstName: true, lastName: true, legalName: true, entityType: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
  ]);

  const where = {
    organizationId,
    deletedAt: null,
    ...(pinned ? { id: documentId } : {}),
    ...(name ? { originalFileName: { contains: name, mode: "insensitive" as const } } : {}),
    ...(category ? { category } : {}),
    ...(scope ?? {}),
  };
  const take = pinned ? 1 : filtered ? SEARCH_LIMIT : BROWSE_LIMIT;
  const [total, docs] = await Promise.all([
    prisma.document.count({ where }),
    prisma.document.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take,
      include: { uploadedByUser: { select: { name: true } } },
    }),
  ]);
  const subjects = await documentSubjects(organizationId, docs);

  const canManage = ctx.permissions.includes("document.manage");
  const members = canManage ? await listDocumentShareRecipients(ctx.activeOrganization.id) : [];

  function categoryLabel(category: string) {
    const key = `ops.documents.categories.${category}` as TranslationKey;
    const out = t(key);
    return out === key ? category : out;
  }

  function visibilityLabel(visibility: string) {
    const key = `ops.documents.visibilities.${visibility}` as TranslationKey;
    const out = t(key);
    return out === key ? visibility : out;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("nav.documents")}</h1>
        <p className="text-sm text-[var(--color-foreground-muted)]">
          {t("ops.documents.subtitle")}
        </p>
      </div>

      {canManage ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t("ops.documents.uploadTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            <DocumentUploader />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="space-y-4">
          <DocumentLibraryFilters
            values={{ q: name, projectId, unitId, buyerId, category: category ?? "" }}
            projects={projects}
            units={units.map((unit) => ({
              id: unit.id,
              projectId: unit.projectId,
              label: `${unit.code} · ${unit.project.name}`,
            }))}
            buyers={buyers.map((buyer) => ({ id: buyer.id, name: buyerDisplayName(buyer) }))}
            categories={DOCUMENT_LIBRARY_CATEGORIES.map((value) => {
              const key = `ops.documents.categories.${value}` as TranslationKey;
              const label = t(key);
              return { value, label: label === key ? value : label };
            })}
          />

          {pinned && docs.length > 0 ? (
            <p className="text-sm text-[var(--color-foreground-muted)]">
              {t("ops.documents.pinned")}
            </p>
          ) : null}

          {!pinned && total > docs.length ? (
            <p className="text-sm text-[var(--color-foreground-muted)]">
              {t(filtered ? "ops.documents.filteredCount" : "ops.documents.latest", {
                shown: docs.length,
                total,
              })}
            </p>
          ) : null}

          {docs.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--color-foreground-muted)]">
              {pinned
                ? t("ops.documents.missing")
                : filtered
                  ? t("ops.documents.filterEmpty")
                  : t("ops.documents.empty")}
            </p>
          ) : (
            <div className="-mx-5 overflow-x-auto border-t border-[var(--color-border)]">
              <table className="min-w-full divide-y divide-[var(--color-border)] text-sm">
                <thead className="text-left text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
                  <tr>
                    <th className="px-5 py-2">{t("ops.documents.name")}</th>
                    <th className="py-2 pr-3">{t("ops.documents.linked")}</th>
                    <th className="py-2 pr-3">{t("ops.documents.category")}</th>
                    <th className="py-2 pr-3">{t("ops.documents.visibility")}</th>
                    <th className="py-2 pr-3">{t("ops.documents.uploadedBy")}</th>
                    <th className="py-2 pr-3">{t("common.date")}</th>
                    {canManage ? (
                      <th className="py-2 pr-3 text-right">{t("ops.documents.share")}</th>
                    ) : null}
                    <th className="py-2 pr-5 text-right">{t("common.download")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {docs.map((d) => (
                    <tr
                      key={d.id}
                      className={pinned ? "bg-[var(--color-surface-inset)]" : undefined}
                    >
                      <td className="max-w-xs truncate px-5 py-3 font-medium">
                        {d.originalFileName}
                      </td>
                      <td className="max-w-xs truncate py-3 pr-3">
                        {subjects[d.id]?.href ? (
                          <Link
                            href={subjects[d.id]!.href!}
                            className="text-[var(--color-brand-700)] hover:underline"
                          >
                            {subjects[d.id]!.label}
                          </Link>
                        ) : (
                          (subjects[d.id]?.label ?? "-")
                        )}
                      </td>
                      <td className="py-3 pr-3">{categoryLabel(d.category)}</td>
                      <td className="py-3 pr-3 text-xs">{visibilityLabel(d.visibility)}</td>
                      <td className="py-3 pr-3">{d.uploadedByUser?.name ?? "-"}</td>
                      <td className="py-3 pr-3 whitespace-nowrap">{formatDate(d.createdAt)}</td>
                      {canManage ? (
                        <td className="py-3 pr-3 text-right">
                          <ShareDocumentButton
                            documentId={d.id}
                            fileName={d.originalFileName}
                            members={members}
                          />
                        </td>
                      ) : null}
                      <td className="py-3 pr-5 text-right">
                        <Link
                          className="text-[var(--color-brand-700)] hover:underline"
                          href={`/api/v1/documents/${d.id}/download`}
                          target="_blank"
                        >
                          {t("common.download")}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
