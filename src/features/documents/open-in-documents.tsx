"use client";

import Link from "next/link";

import { useT } from "@/components/app/i18n-provider";

/** Opens the organization library with this file already selected. */
export function OpenInDocuments({ id }: { id: string }) {
  const t = useT();
  return (
    <Link
      href={`/dokumenti?dokument=${encodeURIComponent(id)}`}
      className="shrink-0 text-xs text-[var(--color-brand-700)] hover:underline"
    >
      {t("ops.documents.openInLibrary")}
    </Link>
  );
}
