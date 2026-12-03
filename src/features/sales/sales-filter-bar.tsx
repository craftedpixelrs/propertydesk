"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { useT } from "@/components/app/i18n-provider";

const PATH = "/prodaje";

const fieldClass =
  "h-10 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-foreground)]";

export interface SalesFilterValues {
  q: string;
  status: string;
  projectId: string;
  currency: string;
  source: string;
  responsibleUserId: string;
  dateFrom: string;
  dateTo: string;
  amountFrom: string;
  amountTo: string;
  view: "list" | "board";
}

export function SalesFilterBar({
  values,
  projects,
  assignees,
  statusOptions,
}: {
  values: SalesFilterValues;
  projects: Array<{ id: string; name: string }>;
  assignees: Array<{ id: string; name: string }>;
  statusOptions: Array<{ value: string; label: string }>;
}) {
  const router = useRouter();
  const t = useT();
  const [pending, startTransition] = useTransition();
  const skipTypedApply = useRef(false);
  const [qLocal, setQLocal] = useState(values.q);
  const [amountFromLocal, setAmountFromLocal] = useState(values.amountFrom);
  const [amountToLocal, setAmountToLocal] = useState(values.amountTo);

  useEffect(() => {
    setQLocal(values.q);
    setAmountFromLocal(values.amountFrom);
    setAmountToLocal(values.amountTo);
  }, [values.q, values.amountFrom, values.amountTo]);

  function apply(patch: Partial<SalesFilterValues>) {
    const next: SalesFilterValues = {
      ...values,
      q: qLocal,
      amountFrom: amountFromLocal,
      amountTo: amountToLocal,
      ...patch,
    };
    const params = new URLSearchParams();
    if (next.q.trim()) params.set("q", next.q.trim());
    if (next.status.trim()) params.set("status", next.status.trim());
    if (next.projectId.trim()) params.set("projectId", next.projectId.trim());
    if (next.currency.trim()) params.set("currency", next.currency.trim());
    if (next.source.trim()) params.set("source", next.source.trim());
    if (next.responsibleUserId.trim()) params.set("responsibleUserId", next.responsibleUserId.trim());
    if (next.dateFrom.trim()) params.set("dateFrom", next.dateFrom.trim());
    if (next.dateTo.trim()) params.set("dateTo", next.dateTo.trim());
    if (next.amountFrom.trim()) params.set("amountFrom", next.amountFrom.trim());
    if (next.amountTo.trim()) params.set("amountTo", next.amountTo.trim());
    if (next.view === "board") params.set("view", "board");
    const qs = params.toString();
    startTransition(() => {
      router.replace(qs ? `${PATH}?${qs}` : PATH, { scroll: false });
    });
  }

  useEffect(() => {
    if (skipTypedApply.current) {
      skipTypedApply.current = false;
      return;
    }
    if (
      qLocal.trim() === values.q.trim() &&
      amountFromLocal.trim() === values.amountFrom.trim() &&
      amountToLocal.trim() === values.amountTo.trim()
    ) {
      return;
    }
    const handle = window.setTimeout(
      () => apply({ q: qLocal, amountFrom: amountFromLocal, amountTo: amountToLocal }),
      350,
    );
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- debounce typed fields only
  }, [qLocal, amountFromLocal, amountToLocal]);

  const hasFilters = Boolean(
    values.q ||
      values.status ||
      values.projectId ||
      values.currency ||
      values.source ||
      values.responsibleUserId ||
      values.dateFrom ||
      values.dateTo ||
      values.amountFrom ||
      values.amountTo,
  );

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4" aria-busy={pending}>
      <input
        type="search"
        value={qLocal}
        onChange={(e) => setQLocal(e.target.value)}
        placeholder={t("deals.sales.searchPlaceholder")}
        className={`${fieldClass} sm:col-span-2`}
        aria-label={t("deals.sales.searchAria")}
        autoComplete="off"
      />
      <select
        value={values.projectId}
        onChange={(e) => apply({ projectId: e.target.value })}
        className={fieldClass}
        aria-label={t("common.allProjects")}
      >
        <option value="">{t("common.allProjects")}</option>
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
      </select>
      <select
        value={values.status}
        onChange={(e) => apply({ status: e.target.value })}
        className={fieldClass}
        aria-label={t("common.statusFilterAria")}
      >
        <option value="">{t("common.allStatuses")}</option>
        {statusOptions.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <select
        value={values.currency}
        onChange={(e) => apply({ currency: e.target.value })}
        className={fieldClass}
        aria-label={t("deals.sales.allCurrencies")}
      >
        <option value="">{t("deals.sales.allCurrencies")}</option>
        <option value="EUR">EUR</option>
        <option value="RSD">RSD</option>
      </select>
      <select
        value={values.source}
        onChange={(e) => apply({ source: e.target.value })}
        className={fieldClass}
        aria-label={t("deals.sales.allSources")}
      >
        <option value="">{t("deals.sales.allSources")}</option>
        <option value="INTERNAL">{t("deals.sourceInternal")}</option>
        <option value="AGENCY">{t("deals.sales.sourceAgency")}</option>
      </select>
      <select
        value={values.responsibleUserId}
        onChange={(e) => apply({ responsibleUserId: e.target.value })}
        className={fieldClass}
        aria-label={t("deals.assignedTo")}
      >
        <option value="">{t("deals.sales.allAssignees")}</option>
        {assignees.map((user) => (
          <option key={user.id} value={user.id}>
            {user.name}
          </option>
        ))}
      </select>
      <div className="hidden sm:block" />
      <LabeledField label={t("deals.sales.dateFrom")}>
        <input
          type="date"
          value={values.dateFrom}
          onChange={(e) => apply({ dateFrom: e.target.value })}
          className={fieldClass}
        />
      </LabeledField>
      <LabeledField label={t("deals.sales.dateTo")}>
        <input
          type="date"
          value={values.dateTo}
          onChange={(e) => apply({ dateTo: e.target.value })}
          className={fieldClass}
        />
      </LabeledField>
      <LabeledField label={t("deals.sales.amountFrom")}>
        <input
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          value={amountFromLocal}
          onChange={(e) => setAmountFromLocal(e.target.value)}
          className={fieldClass}
        />
      </LabeledField>
      <LabeledField label={t("deals.sales.amountTo")}>
        <input
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          value={amountToLocal}
          onChange={(e) => setAmountToLocal(e.target.value)}
          className={fieldClass}
        />
      </LabeledField>
      <div className="flex items-center gap-3 text-sm text-[var(--color-foreground-muted)] sm:col-span-4">
        {pending ? <span>{t("common.updating")}</span> : null}
        {hasFilters ? (
          <button
            type="button"
            className="font-medium text-[var(--color-brand-700)] hover:underline"
            onClick={() => {
              skipTypedApply.current = true;
              setQLocal("");
              setAmountFromLocal("");
              setAmountToLocal("");
              apply({
                q: "",
                status: "",
                projectId: "",
                currency: "",
                source: "",
                responsibleUserId: "",
                dateFrom: "",
                dateTo: "",
                amountFrom: "",
                amountTo: "",
              });
            }}
          >
            {t("common.resetFilters")}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function LabeledField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-[var(--color-foreground-muted)]">{label}</span>
      {children}
    </label>
  );
}
