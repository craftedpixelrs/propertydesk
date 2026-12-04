"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { UnitStatus, UnitType } from "@prisma/client";

import { useT } from "@/components/app/i18n-provider";
import { unitStatusLabel, unitTypeLabel } from "@/lib/i18n";

const PATH = "/jedinice";

const UNIT_STATUSES: UnitStatus[] = [
  "AVAILABLE",
  "ON_HOLD",
  "RESERVED",
  "DEPOSIT_PAID",
  "CONTRACTED",
  "SOLD",
  "BLOCKED",
  "NOT_FOR_SALE",
];

const UNIT_TYPES: UnitType[] = [
  "APARTMENT",
  "GARAGE",
  "PARKING_SPACE",
  "STORAGE",
  "COMMERCIAL",
  "HOUSE",
  "OTHER",
];

const fieldClass =
  "h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm";

export interface UnitsFilterValues {
  q: string;
  projectId: string;
  buildingId: string;
  status: string;
  type: string;
  bedrooms: string;
  bathrooms: string;
  terrace: string;
  garden: string;
}

export function UnitsFilterBar({
  values,
  projects,
  buildings,
}: {
  values: UnitsFilterValues;
  projects: Array<{ id: string; name: string }>;
  buildings: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [qLocal, setQLocal] = useState(values.q);

  useEffect(() => {
    setQLocal(values.q);
  }, [values.q]);

  function apply(patch: Partial<UnitsFilterValues>) {
    const next: UnitsFilterValues = { ...values, q: qLocal, ...patch };
    const params = new URLSearchParams();
    if (next.q.trim()) params.set("q", next.q.trim());
    if (next.projectId.trim()) params.set("projectId", next.projectId.trim());
    if (next.buildingId.trim()) params.set("buildingId", next.buildingId.trim());
    if (next.status.trim()) params.set("status", next.status.trim());
    if (next.type.trim()) params.set("type", next.type.trim());
    if (next.bedrooms.trim()) params.set("bedrooms", next.bedrooms.trim());
    if (next.bathrooms.trim()) params.set("bathrooms", next.bathrooms.trim());
    if (next.terrace.trim()) params.set("terrace", next.terrace.trim());
    if (next.garden.trim()) params.set("garden", next.garden.trim());
    const qs = params.toString();
    startTransition(() => {
      router.replace(qs ? `${PATH}?${qs}` : PATH, { scroll: false });
    });
  }

  useEffect(() => {
    if (qLocal.trim() === values.q.trim()) return;
    const handle = window.setTimeout(() => apply({ q: qLocal }), 350);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- debounce only on qLocal
  }, [qLocal]);

  const hasFilters = Boolean(
    values.q ||
    values.projectId ||
    values.buildingId ||
    values.status ||
    values.type ||
    values.bedrooms ||
    values.bathrooms ||
    values.terrace ||
    values.garden,
  );

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4" aria-busy={pending}>
      <input
        type="search"
        value={qLocal}
        onChange={(e) => setQLocal(e.target.value)}
        placeholder={t("inventory.units.searchPlaceholder")}
        className={`${fieldClass} sm:col-span-2`}
        aria-label={t("inventory.units.searchAria")}
      />
      <select
        value={values.projectId}
        onChange={(e) => apply({ projectId: e.target.value, buildingId: "" })}
        className={fieldClass}
        aria-label={t("inventory.units.projectAria")}
      >
        <option value="">{t("common.allProjects")}</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <select
        value={values.buildingId}
        onChange={(e) => apply({ buildingId: e.target.value })}
        className={fieldClass}
        aria-label={t("inventory.units.buildingAria")}
      >
        <option value="">{t("inventory.units.allBuildings")}</option>
        {buildings.map((building) => (
          <option key={building.id} value={building.id}>
            {building.name}
          </option>
        ))}
      </select>
      <select
        value={values.status}
        onChange={(e) => apply({ status: e.target.value })}
        className={fieldClass}
        aria-label={t("inventory.units.statusAria")}
      >
        <option value="">{t("common.allStatuses")}</option>
        {UNIT_STATUSES.map((value) => (
          <option key={value} value={value}>
            {unitStatusLabel(value, t)}
          </option>
        ))}
      </select>
      <select
        value={values.type}
        onChange={(e) => apply({ type: e.target.value })}
        className={fieldClass}
        aria-label={t("inventory.units.typeAria")}
      >
        <option value="">{t("inventory.units.allTypes")}</option>
        {UNIT_TYPES.map((value) => (
          <option key={value} value={value}>
            {unitTypeLabel(value, t)}
          </option>
        ))}
      </select>
      <select
        value={values.bedrooms}
        onChange={(e) => apply({ bedrooms: e.target.value })}
        className={fieldClass}
        aria-label={t("inventory.units.filterBedrooms")}
      >
        <option value="">{t("inventory.units.filterBedrooms")}</option>
        <option value="1">1</option>
        <option value="2">2</option>
        <option value="3">3</option>
        <option value="4+">4+</option>
      </select>
      <select
        value={values.bathrooms}
        onChange={(e) => apply({ bathrooms: e.target.value })}
        className={fieldClass}
        aria-label={t("inventory.units.filterBathrooms")}
      >
        <option value="">{t("inventory.units.filterBathrooms")}</option>
        <option value="1">1</option>
        <option value="2">2</option>
        <option value="3">3</option>
      </select>
      <select
        value={values.terrace}
        onChange={(e) => apply({ terrace: e.target.value })}
        className={fieldClass}
        aria-label={t("inventory.units.filterTerrace")}
      >
        <option value="">{t("inventory.units.filterTerrace")}</option>
        <option value="yes">{t("inventory.units.filterHas")}</option>
      </select>
      <select
        value={values.garden}
        onChange={(e) => apply({ garden: e.target.value })}
        className={fieldClass}
        aria-label={t("inventory.units.filterGarden")}
      >
        <option value="">{t("inventory.units.filterGarden")}</option>
        <option value="yes">{t("inventory.units.filterHas")}</option>
      </select>
      <div className="flex items-center gap-3 text-sm text-[var(--color-foreground-muted)] sm:col-span-4">
        {pending ? <span>{t("inventory.units.updating")}</span> : null}
        {hasFilters ? (
          <button
            type="button"
            className="font-medium text-[var(--color-brand-700)] hover:underline"
            onClick={() => {
              setQLocal("");
              apply({
                q: "",
                projectId: "",
                buildingId: "",
                status: "",
                type: "",
                bedrooms: "",
                bathrooms: "",
                terrace: "",
                garden: "",
              });
            }}
          >
            {t("inventory.units.resetFilters")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
