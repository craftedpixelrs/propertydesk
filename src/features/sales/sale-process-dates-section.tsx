"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { useT } from "@/components/app/i18n-provider";
import { apiClient, ApiClientError } from "@/lib/api-client";

interface Props {
  saleId: string;
  creditDocsSentAt: string | null;
  clauseIssuedAt: string | null;
  canManage: boolean;
}

/**
 * Datumi koji povezuju prodaju sa tokom projekta (faza 4). Kada su
 * ispunjeni za sve aktivne prodaje projekta, koraci `credit-docs` i
 * `clauses` se automatski prikazuju kao završeni (vidi
 * `loadSalesDerivedStatuses` u process servisu).
 */
export function SaleProcessDatesSection({
  saleId,
  creditDocsSentAt,
  clauseIssuedAt,
  canManage,
}: Props) {
  const t = useT();
  const router = useRouter();
  const [credit, setCredit] = useState(creditDocsSentAt ?? "");
  const [clause, setClause] = useState(clauseIssuedAt ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    setSaving(true);
    try {
      await apiClient.patch(`/sales/${saleId}/process-dates`, {
        creditDocsSentAt: credit || null,
        clauseIssuedAt: clause || null,
      });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className="text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
            {t("deals.sales.creditDocsSentAt")}
          </span>
          <input
            type="date"
            value={credit}
            onChange={(e) => setCredit(e.target.value)}
            disabled={!canManage}
            className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm disabled:bg-slate-50"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
            {t("deals.sales.clauseIssuedAt")}
          </span>
          <input
            type="date"
            value={clause}
            onChange={(e) => setClause(e.target.value)}
            disabled={!canManage}
            className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm disabled:bg-slate-50"
          />
        </label>
      </div>
      {canManage ? (
        <div className="flex items-center gap-2">
          <Button type="button" onClick={save} disabled={saving} size="sm">
            {saving ? t("common.saving") : t("common.saveChanges")}
          </Button>
          {error ? <span className="text-sm text-red-700">{error}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
