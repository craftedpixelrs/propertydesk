"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { useT } from "@/components/app/i18n-provider";

const PATH = "/dokumenti";

const fieldClass =
  "h-10 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-foreground)]";

export interface DocumentFilterValues {
  q: string;
  projectId: string;
  unitId: string;
  buyerId: string;
  category: string;
}

export function DocumentLibraryFilters({
  values,
  projects,
  units,
  buyers,
  categories,
}: {
  values: DocumentFilterValues;
  projects: Array<{ id: string; name: string }>;
  units: Array<{ id: string; projectId: string; label: string }>;
  buyers: Array<{ id: string; name: string }>;
  categories: Array<{ value: string; label: string }>;
}) {
  const router = useRouter();
  const t = useT();
  const [pending, startTransition] = useTransition();
  const skipTypedApply = useRef(false);
  const [qLocal, setQLocal] = useState(values.q);

  useEffect(() => {
    setQLocal(values.q);
  }, [values.q]);

  function apply(patch: Partial<DocumentFilterValues>) {
    const next: DocumentFilterValues = { ...values, q: qLocal, ...patch };
    const params = new URLSearchParams();
    if (next.q.trim()) params.set("q", next.q.trim());
    if (next.projectId.trim()) params.set("projekat", next.projectId.trim());
    if (next.unitId.trim()) params.set("jedinica", next.unitId.trim());
    if (next.buyerId.trim()) params.set("kupac", next.buyerId.trim());
    if (next.category.trim()) params.set("kategorija", next.category.trim());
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
    if (qLocal.trim() === values.q.trim()) return;
    const handle = window.setTimeout(() => apply({ q: qLocal }), 350);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- debounce the name field only
  }, [qLocal]);

  const visibleUnits = values.projectId
    ? units.filter((unit) => unit.projectId === values.projectId)
    : units;
  const selectedUnit = units.find((unit) => unit.id === values.unitId);
  const unitOptions =
    selectedUnit && !visibleUnits.some((unit) => unit.id === selectedUnit.id)
      ? [selectedUnit, ...visibleUnits]
      : visibleUnits;

  const hasFilters = Boolean(
    values.q || values.projectId || values.unitId || values.buyerId || values.category,
  );

  return (
    <div className="space-y-3" aria-busy={pending}>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
        <label className="block space-y-1">
          <span className="text-xs text-[var(--color-foreground-muted)]">
            {t("ops.documents.searchLabel")}
          </span>
          <input
            type="search"
            value={qLocal}
            onChange={(event) => setQLocal(event.target.value)}
            placeholder={t("ops.documents.searchPlaceholder")}
            className={fieldClass}
            autoComplete="off"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-[var(--color-foreground-muted)]">
            {t("ops.documents.filterProject")}
          </span>
          <select
            value={values.projectId}
            onChange={(event) => {
              const projectId = event.target.value;
              const unitOk =
                !values.unitId ||
                units.some((unit) => unit.id === values.unitId && unit.projectId === projectId);
              apply({
                projectId,
                unitId: projectId && !unitOk ? "" : values.unitId,
              });
            }}
            className={fieldClass}
          >
            <option value="">{t("common.allProjects")}</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-[var(--color-foreground-muted)]">
            {t("ops.documents.filterUnit")}
          </span>
          <select
            value={values.unitId}
            onChange={(event) => {
              const unitId = event.target.value;
              const unit = units.find((item) => item.id === unitId);
              apply({ unitId, projectId: unit ? unit.projectId : values.projectId });
            }}
            className={fieldClass}
          >
            <option value="">{t("ops.documents.allUnits")}</option>
            {unitOptions.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-[var(--color-foreground-muted)]">
            {t("ops.documents.filterBuyer")}
          </span>
          <select
            value={values.buyerId}
            onChange={(event) => apply({ buyerId: event.target.value })}
            className={fieldClass}
          >
            <option value="">{t("ops.documents.allBuyers")}</option>
            {buyers.map((buyer) => (
              <option key={buyer.id} value={buyer.id}>
                {buyer.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-[var(--color-foreground-muted)]">
            {t("ops.documents.category")}
          </span>
          <select
            value={values.category}
            onChange={(event) => apply({ category: event.target.value })}
            className={fieldClass}
          >
            <option value="">{t("ops.documents.allCategories")}</option>
            {categories.map((category) => (
              <option key={category.value} value={category.value}>
                {category.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {pending || hasFilters ? (
        <div className="flex items-center gap-3 text-sm text-[var(--color-foreground-muted)]">
          {pending ? <span>{t("common.updating")}</span> : null}
          {hasFilters ? (
            <button
              type="button"
              className="font-medium text-[var(--color-brand-700)] hover:underline"
              onClick={() => {
                skipTypedApply.current = true;
                setQLocal("");
                apply({ q: "", projectId: "", unitId: "", buyerId: "", category: "" });
              }}
            >
              {t("common.resetFilters")}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
