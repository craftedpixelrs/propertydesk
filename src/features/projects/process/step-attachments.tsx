"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useT } from "@/components/app/i18n-provider";
import { apiClient, ApiClientError } from "@/lib/api-client";
import { formatDateTime } from "@/lib/formatters";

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

  const heading = place === "item" ? t("process.documentsForItem") : t("process.documentsForStep");
  const hint =
    place === "item"
      ? t("process.documentsForItemHint", { name: subject?.trim() || t("process.itemLabel") })
      : t("process.documentsForStepHint");

  return (
    <section className="space-y-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] p-4">
      <div>
        <h3 className="text-sm font-semibold text-[var(--color-foreground)]">{heading}</h3>
        <p className="mt-1 text-sm text-[var(--color-foreground-muted)]">{hint}</p>
      </div>
      {loading ? (
        <p className="text-sm text-[var(--color-foreground-muted)]">{t("common.loading")}</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-[var(--color-foreground-muted)]">
          {t("process.documentsEmpty")}
        </p>
      ) : (
        <ul className="space-y-1">
          {items.map((doc) => (
            <li
              key={doc.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--color-border)] bg-white px-3 py-2 text-sm"
            >
              <div className="min-w-0">
                <a
                  href={`/api/v1/documents/${doc.id}/download`}
                  className="truncate font-medium text-[var(--color-brand-700)] hover:underline"
                >
                  {doc.originalFileName}
                </a>
                <div className="text-xs text-[var(--color-foreground-muted)]">
                  {doc.uploadedByUser?.name ?? "—"} · {formatDateTime(doc.createdAt)}
                </div>
              </div>
              {canManage ? (
                <Button type="button" variant="outline" size="sm" onClick={() => onDelete(doc.id)}>
                  {t("common.delete")}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canManage ? (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-dashed border-[var(--color-border-strong)] bg-white px-3 py-3">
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
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={uploading}
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? t("process.uploadingFile") : t("process.pickFile")}
          </Button>
          <span className="text-sm text-[var(--color-foreground-muted)]">
            {t("process.uploadZoneHint")}
          </span>
        </div>
      ) : null}
      {error ? <div className="text-sm text-red-700">{error}</div> : null}
    </section>
  );
}
