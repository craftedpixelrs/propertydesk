"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { useT } from "@/components/app/i18n-provider";
import type { TranslationKey } from "@/lib/i18n";

const CATEGORY_VALUES = [
  "OTHER",
  "PROJECT",
  "UNIT",
  "BUYER",
  "SALE",
  "PAYMENT",
  "AGENCY",
  "COMMISSION",
] as const;

const VISIBILITY_VALUES = ["INTERNAL", "INVESTOR_TEAM", "AGENCY_SHARED", "BUYER_SHARED"] as const;

/**
 * Standalone uploader for the /dokumenti page. For entity-scoped uploads
 * (attached to a sale/buyer/unit), the same POST endpoint is called with
 * `entityType` + `entityId` fields.
 */
export function DocumentUploader({
  defaultEntityType = "General",
  defaultEntityId = "general",
}: {
  defaultEntityType?: string;
  defaultEntityId?: string;
}) {
  const t = useT();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [category, setCategory] = useState("OTHER");
  const [visibility, setVisibility] = useState("INTERNAL");
  const entityType = defaultEntityType;
  const entityId = defaultEntityId;
  const [busy, setBusy] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function submit() {
    const file = inputRef.current?.files?.[0];
    if (!file) {
      setError(t("ops.documents.chooseFile"));
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("category", category);
      form.append("visibility", visibility);
      form.append("entityType", entityType || "General");
      form.append("entityId", entityId || "general");
      const res = await fetch("/api/v1/documents", { method: "POST", body: form });
      if (!res.ok) {
        const payload = await res.json().catch(() => null);
        throw new Error(
          (payload?.error?.message as string | undefined) ?? t("ops.documents.uploadFailed"),
        );
      }
      setSuccess(t("ops.documents.uploadedSuccess", { name: file.name }));
      setFileName(null);
      if (inputRef.current) inputRef.current.value = "";
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.generic"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-700">
          {error}
        </div>
      ) : null}
      {success ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-2 text-sm text-emerald-700">
          {success}
        </div>
      ) : null}
      <p className="text-sm text-[var(--color-foreground-muted)]">
        {t("ops.documents.uploadHint")}
      </p>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)_auto] lg:items-end">
        <label className="block space-y-1">
          <span className="text-xs text-[var(--color-foreground-muted)]">
            {t("ops.documents.category")}
          </span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-10 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
          >
            {CATEGORY_VALUES.map((value) => (
              <option key={value} value={value}>
                {t(`ops.documents.categories.${value}` as TranslationKey)}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-[var(--color-foreground-muted)]">
            {t("ops.documents.visibility")}
          </span>
          <select
            value={visibility}
            onChange={(e) => setVisibility(e.target.value)}
            className="h-10 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
          >
            {VISIBILITY_VALUES.map((value) => (
              <option key={value} value={value}>
                {t(`ops.documents.visibilities.${value}` as TranslationKey)}
              </option>
            ))}
          </select>
        </label>
        <div className="space-y-1">
          <span className="block text-xs text-[var(--color-foreground-muted)]">
            {t("ops.documents.name")}
          </span>
          <div className="flex h-10 min-w-0 items-center gap-2">
            <input
              type="file"
              ref={inputRef}
              className="sr-only"
              onChange={(event) => setFileName(event.target.files?.[0]?.name ?? null)}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => inputRef.current?.click()}
            >
              {t("ops.documents.pickFile")}
            </Button>
            <span className="truncate text-sm text-[var(--color-foreground-muted)]">
              {fileName ?? t("ops.documents.noFile")}
            </span>
          </div>
        </div>
        <Button type="button" size="sm" className="h-10" loading={busy} onClick={submit}>
          {t("common.upload")}
        </Button>
      </div>
    </div>
  );
}
