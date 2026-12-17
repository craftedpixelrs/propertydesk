"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useT } from "@/components/app/i18n-provider";
import { apiClient, ApiClientError } from "@/lib/api-client";
import { formatDateTime } from "@/lib/formatters";

/** Čitljivo formatirana veličina u KB/MB/GB za prikaz pored imena. */
function formatBytes(bytes: number): string {
  if (!bytes || bytes < 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let value = bytes;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value.toFixed(value >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

/** Jedna ikona po familiji tipa fajla — dovoljno da korisnik vidi o čemu se radi. */
function fileIcon(mime: string, name: string): string {
  const m = (mime || "").toLowerCase();
  const n = name.toLowerCase();
  if (m.startsWith("image/")) return "🖼️";
  if (m === "application/pdf" || n.endsWith(".pdf")) return "📕";
  if (m.includes("spreadsheet") || n.endsWith(".xlsx") || n.endsWith(".xls") || n.endsWith(".csv"))
    return "📊";
  if (m.includes("word") || n.endsWith(".doc") || n.endsWith(".docx")) return "📝";
  if (m.includes("zip") || n.endsWith(".zip") || n.endsWith(".7z") || n.endsWith(".rar"))
    return "🗜️";
  return "📄";
}

/**
 * Prikaz i dodavanje fajlova zakačenih za korak ili stavku spiska na
 * koraku. Namerno se ne oslanja na `router.refresh()` — lista se čita
 * i osvežava preko REST-a, tako da ekran sa procesom može ostati
 * razvijen tokom slanja.
 */

interface DocumentSummary {
  id: string;
  originalFileName: string;
  size: number;
  mimeType: string;
  createdAt: string;
  uploadedByUser: { id: string; name: string } | null;
}

interface Props {
  entityType: "ProjectStep" | "ProjectStepItem";
  entityId: string;
  canManage: boolean;
  /** step = fajlovi celog koraka, item = fajlovi jedne stavke spiska. */
  place: "step" | "item";
  /** Naziv stavke, da se na okviru vidi tačno šta se kači. */
  subject?: string;
  onChange?: () => void;
}

export function StepAttachments({
  entityType,
  entityId,
  canManage,
  place,
  subject,
  onChange,
}: Props) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<DocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // GET /documents vraća niz u `data`, ne `{ items }`. Ako oblik
      // ipak stigne umotan, uzmi `items`. Nikad ne ostavljaj `undefined`,
      // jer `.length` na sledećem renderu ruši celu stranicu projekta.
      const data = await apiClient.get<DocumentSummary[] | { items?: DocumentSummary[] }>(
        `/documents`,
        { query: { entityType, entityId, pageSize: 100 } },
      );
      const list = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
      setItems(list);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    } finally {
      setLoading(false);
    }
  }, [entityType, entityId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onUpload(file: File) {
    setError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("category", "PROJECT");
      form.append("entityType", entityType);
      form.append("entityId", entityId);
      form.append("visibility", "INTERNAL");
      const res = await fetch("/api/v1/documents", {
        method: "POST",
        body: form,
        credentials: "include",
      });
      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        throw new Error(payload.error?.message ?? `HTTP ${res.status}`);
      }
      await load();
      onChange?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.unexpectedError"));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function onDelete(id: string) {
    if (!confirm(t("manager.documents.deleteConfirm"))) return;
    setError(null);
    try {
      await apiClient.delete(`/documents/${id}`);
      await load();
      onChange?.();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    }
  }

  // Naslov i opis: stavka ima svoj podnaslov; za ceo korak idemo pod
  // „Dodatna dokumenta“ unutar tab-a Dokumenta, pa se zamenjuju
  // nestandardnim preglednim naslovima.
  const heading = place === "item" ? t("process.documentsForItem") : t("process.extraDocsHeading");
  const hint =
    place === "item"
      ? t("process.documentsForItemHint", { name: subject?.trim() || t("process.itemLabel") })
      : t("process.extraDocsHint");

  const containerCls =
    place === "item"
      ? "rounded-md bg-white p-3"
      : "rounded-lg border border-[var(--color-border)] bg-white p-4 shadow-sm";

  return (
    <section className={containerCls}>
      {place === "item" ? null : (
        <div>
          <h3 className="text-sm font-semibold text-[var(--color-foreground)]">{heading}</h3>
          <p className="mt-1 text-sm text-[var(--color-foreground-muted)]">{hint}</p>
        </div>
      )}

      {/* Spisak fajlova */}
      {loading ? (
        <p className="mt-3 text-sm text-[var(--color-foreground-muted)]">{t("common.loading")}</p>
      ) : items.length === 0 ? (
        <p className="mt-3 rounded-md border border-dashed border-[var(--color-border)] bg-[var(--color-surface-inset)] px-3 py-4 text-center text-sm text-[var(--color-foreground-muted)]">
          {t("process.documentsEmpty")}
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-[var(--color-border)] overflow-hidden rounded-md border border-[var(--color-border)]">
          {items.map((doc) => (
            <li
              key={doc.id}
              className="flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-2 text-sm hover:bg-[var(--color-surface-inset)]"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className="text-lg" aria-hidden>
                  {fileIcon(doc.mimeType, doc.originalFileName)}
                </span>
                <div className="min-w-0 flex-1">
                  <a
                    href={`/api/v1/documents/${doc.id}/download`}
                    className="block truncate font-medium text-[var(--color-brand-700)] hover:underline"
                  >
                    {doc.originalFileName}
                  </a>
                  <div className="text-xs text-[var(--color-foreground-muted)]">
                    {formatBytes(doc.size)} · {doc.uploadedByUser?.name ?? "—"} ·{" "}
                    {formatDateTime(doc.createdAt)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <Button asChild type="button" variant="outline" size="sm">
                  <a href={`/api/v1/documents/${doc.id}/download`}>{t("process.downloadFile")}</a>
                </Button>
                {canManage ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onDelete(doc.id)}
                  >
                    {t("common.delete")}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Uploader — jasan drop target */}
      {canManage ? (
        <div className="mt-3 rounded-lg border-2 border-dashed border-[var(--color-border-strong)] bg-[var(--color-surface-inset)] p-4 text-center transition hover:border-[var(--color-brand-700)] hover:bg-sky-50">
          <input
            ref={inputRef}
            id={`upload-${entityType}-${entityId}`}
            type="file"
            className="sr-only"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              if (file) void onUpload(file);
            }}
            disabled={uploading}
          />
          <div className="mb-2 text-2xl" aria-hidden>
            📤
          </div>
          <Button type="button" loading={uploading} onClick={() => inputRef.current?.click()}>
            {uploading ? t("process.uploadingFile") : t("process.pickFile")}
          </Button>
          <p className="mt-2 text-xs text-[var(--color-foreground-muted)]">
            {t("process.uploadZoneHint")}
          </p>
        </div>
      ) : null}

      {error ? <div className="mt-2 text-sm text-red-700">{error}</div> : null}
    </section>
  );
}
