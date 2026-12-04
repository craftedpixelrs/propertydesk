"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FormActions } from "@/components/forms/form-actions";
import { useT } from "@/components/app/i18n-provider";
import { apiClient, ApiClientError } from "@/lib/api-client";
import { unitTypeLabel } from "@/lib/i18n";
import { decodeRoom, countKind } from "@/lib/units/room-catalog";
import { cleanRooms, sumRooms, unitKeepsRooms } from "@/lib/units/rooms";
import { UnitRoomsEditor, type RoomDraft } from "@/features/units/unit-rooms-editor";

interface FloorOpt {
  id: string;
  label: string;
}
interface EntranceOpt {
  id: string;
  code: string;
  name: string;
  floors: FloorOpt[];
}
export interface BuildingOpt {
  id: string;
  code: string;
  name: string;
  entrances: EntranceOpt[];
}

const UNIT_TYPE_VALUES = [
  "APARTMENT",
  "GARAGE",
  "PARKING_SPACE",
  "STORAGE",
  "COMMERCIAL",
  "HOUSE",
  "OTHER",
] as const;

interface UnitFormProps {
  projectId: string;
  structure: BuildingOpt[];
  mode?: "create" | "edit";
  unitId?: string;
  initialValues?: Record<string, string>;
  initialRooms?: RoomDraft[];
  expectedVersion?: number;
  variant?: "page" | "embedded";
  onCancel?: () => void;
}

export function NewUnitForm({
  projectId,
  structure,
  mode = "create",
  unitId,
  initialValues,
  initialRooms,
  expectedVersion,
  variant = "page",
  onCancel,
}: UnitFormProps) {
  const t = useT();
  const router = useRouter();
  const isEdit = mode === "edit";
  const [values, setValues] = useState<Record<string, string>>(() =>
    withListedFinal(initialValues),
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [priceChangeReason, setPriceChangeReason] = useState<string>("");
  const [rooms, setRooms] = useState<RoomDraft[]>(initialRooms ?? []);
  const roomsApply = unitKeepsRooms(values.type ?? "");
  const roomTotal = roomsApply
    ? sumRooms(
        rooms.map((room) => ({
          name: room.name,
          area: Number(room.area.replace(",", ".")),
        })),
      )
    : null;

  const selectedBuilding = structure.find((b) => b.id === values.buildingId);
  const selectedEntrance = selectedBuilding?.entrances.find((e) => e.id === values.entranceId);

  const [savedBasePrice, setSavedBasePrice] = useState(initialValues?.basePrice ?? "");
  const [savedPerM2, setSavedPerM2] = useState(initialValues?.pricePerSquareMeter ?? "");
  const [version, setVersion] = useState(expectedVersion);
  const [syncingPrice, setSyncingPrice] = useState(false);
  const priceRequest = useRef(0);
  const basePriceChanged = isEdit && (values.basePrice ?? "") !== savedBasePrice;
  const perM2Changed = isEdit && (values.pricePerSquareMeter ?? "") !== savedPerM2;
  const priceChanged = basePriceChanged || perM2Changed;

  function setValue(name: string, value: string) {
    setValues((prev) => {
      const next = { ...prev, [name]: value };
      if (name === "buildingId") {
        next.entranceId = "";
        next.floorId = "";
      }
      if (name === "entranceId") {
        next.floorId = "";
      }
      if (name === "pricePerSquareMeter" || name === "totalArea") {
        const areaRaw = name === "totalArea" ? value : (next.totalArea ?? "");
        const perM2Raw = name === "pricePerSquareMeter" ? value : (next.pricePerSquareMeter ?? "");
        const total = listedTotal(areaRaw, perM2Raw);
        if (total != null) {
          next.basePrice = total;
          next.finalPrice = total;
        }
      }
      return next;
    });
  }

  function changeRooms(next: RoomDraft[]) {
    setRooms(next);
    if (!unitKeepsRooms(values.type ?? "")) return;
    const sum = sumRooms(
      next.map((room) => ({ name: room.name, area: Number(room.area.replace(",", ".")) })),
    );
    if (sum != null) setValue("totalArea", sum);
    const bedrooms = countKind(
      next.map((room) => room.name),
      "bedroom",
    );
    if (bedrooms > 0) setValue("bedrooms", String(bedrooms));
  }

  useEffect(() => {
    if (!isEdit || !unitId || !priceChanged || priceChangeReason.trim().length === 0) return;
    const total = listedTotal(values.totalArea ?? "", values.pricePerSquareMeter ?? "");
    if (total == null) return;
    const area = Number((values.totalArea ?? "").replace(",", "."));
    const perM2 = Number((values.pricePerSquareMeter ?? "").replace(",", "."));
    const reason = priceChangeReason.trim();
    const perM2Text = values.pricePerSquareMeter ?? "";
    const seq = ++priceRequest.current;
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      setSyncingPrice(true);
      apiClient
        .patch<{ finalPrice: unknown; basePrice: unknown; version: number }>(`/units/${unitId}`, {
          totalArea: area,
          pricePerSquareMeter: perM2,
          basePrice: Number(total),
          expectedVersion: version,
          priceChangeReason: reason,
        })
        .then((updated) => {
          if (!active || seq !== priceRequest.current) return;
          setSavedBasePrice(total);
          setSavedPerM2(perM2Text);
          setVersion(updated.version);
          setValues((prev) => ({
            ...prev,
            basePrice: moneyString(updated.basePrice) || total,
            finalPrice: moneyString(updated.finalPrice) || total,
          }));
        })
        .catch(() => {
          // The locked field already shows the product. The next save persists it.
        })
        .finally(() => {
          if (active && seq === priceRequest.current) setSyncingPrice(false);
        });
    }, 600);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    isEdit,
    unitId,
    priceChanged,
    priceChangeReason,
    values.totalArea,
    values.pricePerSquareMeter,
    version,
  ]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setFieldErrors({});
    try {
      const numericKeys = [
        "totalArea",
        "internalArea",
        "basePrice",
        "finalPrice",
        "pricePerSquareMeter",
        "vatRate",
        "bedrooms",
      ];

      const roomRows = rooms.map((room) => ({
        name: room.name,
        area: Number(room.area.replace(",", ".")),
      }));
      const customNames = rooms
        .map((room) => decodeRoom(room.name))
        .filter((parsed) => parsed.kind === "other" && parsed.custom.trim());
      const duplicateCustom =
        new Set(customNames.map((parsed) => parsed.custom.trim().toLowerCase())).size !==
        customNames.length;
      const incompleteRoom =
        roomsApply &&
        (duplicateCustom ||
          rooms.some((room) => {
            const raw = room.area.trim();
            const parsed = room.name.trim() ? decodeRoom(room.name) : null;
            const named =
              parsed != null && (parsed.kind !== "other" || parsed.custom.trim().length > 0);
            if (!named && !raw) return false;
            const area = Number(raw.replace(",", "."));
            return !named || !Number.isFinite(area) || area <= 0;
          }));
      if (incompleteRoom) {
        setError(t("inventory.units.roomInvalid"));
        setLoading(false);
        return;
      }
      const roomPayload = roomsApply ? cleanRooms(roomRows) : [];

      if (isEdit && unitId) {
        // PATCH: send only fields we actually manage in the form.
        const payload: Record<string, unknown> = {};
        payload.type = values.type;
        payload.currency = values.currency || "EUR";
        payload.buildingId = values.buildingId || null;
        payload.entranceId = values.entranceId || null;
        payload.floorId = values.floorId || null;
        for (const key of numericKeys) {
          const raw = values[key];
          if (raw === undefined) continue;
          payload[key] = raw === "" ? null : Number(raw.replace(",", "."));
        }
        payload.rooms = roomPayload;
        payload.structure = values.structure || null;
        payload.orientation = values.orientation || null;
        payload.publicDescription = values.publicDescription || null;
        payload.internalNotes = values.internalNotes || null;
        if (typeof version === "number") {
          payload.expectedVersion = version;
        }
        if (priceChanged && priceChangeReason.trim().length > 0) {
          payload.priceChangeReason = priceChangeReason.trim();
        }
        await apiClient.patch(`/units/${unitId}`, payload);
        if (variant === "embedded") {
          onCancel?.();
          router.refresh();
        } else {
          router.push(`/jedinice/${unitId}`);
          router.refresh();
        }
      } else {
        const payload: Record<string, unknown> = {
          projectId,
          code: values.code,
          type: values.type,
          currency: values.currency || "EUR",
        };
        if (values.buildingId) payload.buildingId = values.buildingId;
        if (values.entranceId) payload.entranceId = values.entranceId;
        if (values.floorId) payload.floorId = values.floorId;
        for (const key of numericKeys) {
          if (values[key]) payload[key] = Number(values[key].replace(",", "."));
        }
        if (values.structure) payload.structure = values.structure;
        if (values.orientation) payload.orientation = values.orientation;
        if (values.publicDescription) payload.publicDescription = values.publicDescription;
        if (values.internalNotes) payload.internalNotes = values.internalNotes;
        if (roomPayload.length > 0) payload.rooms = roomPayload;

        const unit = await apiClient.post<{ id: string }>("/units", payload);
        router.push(`/jedinice/${unit.id}`);
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
        setFieldErrors(err.fieldErrors ?? {});
      } else {
        setError(t("common.unexpectedError"));
      }
    } finally {
      setLoading(false);
    }
  }

  const form = (
    <form className="grid grid-cols-1 gap-4 sm:grid-cols-2" onSubmit={onSubmit}>
      <Field
        name="code"
        label={t("units.fields.code")}
        required
        value={values.code ?? ""}
        onChange={(v) => setValue("code", v)}
        errors={fieldErrors.code}
        disabled={isEdit}
        hint={isEdit ? t("inventory.units.codeImmutable") : undefined}
      />
      <div className="space-y-1">
        <label className="text-sm font-medium">{t("units.fields.type")}</label>
        <select
          value={values.type ?? "APARTMENT"}
          onChange={(e) => setValue("type", e.target.value)}
          className="h-11 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
        >
          {UNIT_TYPE_VALUES.map((value) => (
            <option key={value} value={value}>
              {unitTypeLabel(value, t)}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1">
        <label className="text-sm font-medium">{t("units.columns.building")}</label>
        <select
          value={values.buildingId ?? ""}
          onChange={(e) => setValue("buildingId", e.target.value)}
          className="h-11 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
        >
          <option value="">{t("inventory.form.unspecified")}</option>
          {structure.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} ({b.code})
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label className="text-sm font-medium">{t("units.columns.entrance")}</label>
        <select
          value={values.entranceId ?? ""}
          onChange={(e) => setValue("entranceId", e.target.value)}
          disabled={!selectedBuilding}
          className="h-11 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm disabled:opacity-50"
        >
          <option value="">{t("inventory.form.unspecified")}</option>
          {selectedBuilding?.entrances.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name} ({e.code})
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label className="text-sm font-medium">{t("units.columns.floor")}</label>
        <select
          value={values.floorId ?? ""}
          onChange={(e) => setValue("floorId", e.target.value)}
          disabled={!selectedEntrance}
          className="h-11 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm disabled:opacity-50"
        >
          <option value="">{t("inventory.form.unspecified")}</option>
          {selectedEntrance?.floors.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
      </div>
      <Field
        name="structure"
        label={t("units.fields.structure")}
        value={values.structure ?? ""}
        onChange={(v) => setValue("structure", v)}
      />

      {roomsApply ? <UnitRoomsEditor rooms={rooms} onChange={changeRooms} /> : null}

      <Field
        name="totalArea"
        label={t("units.fields.totalArea")}
        type="number"
        required
        value={roomTotal ?? values.totalArea ?? ""}
        onChange={(v) => setValue("totalArea", v)}
        errors={fieldErrors.totalArea}
        disabled={roomTotal != null}
        hint={roomTotal != null ? t("inventory.units.areaFromRooms") : undefined}
      />
      <Field
        name="internalArea"
        label={t("units.fields.internalArea")}
        type="number"
        value={values.internalArea ?? ""}
        onChange={(v) => setValue("internalArea", v)}
      />

      <div className="space-y-1">
        <Field
          name="pricePerSquareMeter"
          label={t("units.fields.pricePerSquareMeter")}
          type="number"
          value={values.pricePerSquareMeter ?? ""}
          onChange={(v) => setValue("pricePerSquareMeter", v)}
          errors={fieldErrors.pricePerSquareMeter}
        />
        <p className="text-xs text-[var(--color-foreground-muted)]">
          {t("units.fields.pricePerSquareMeterHint")}
        </p>
      </div>
      <Field
        name="basePrice"
        label={t("units.fields.basePrice")}
        type="number"
        required
        value={values.basePrice ?? ""}
        onChange={(v) => setValue("basePrice", v)}
        errors={fieldErrors.basePrice}
      />
      <Field
        name="finalPrice"
        label={t("units.fields.finalPrice")}
        type="number"
        value={values.finalPrice ?? ""}
        onChange={() => {}}
        disabled
        hint={
          syncingPrice
            ? `${t("units.fields.finalPriceLocked")} ${t("common.saving")}`
            : t("units.fields.finalPriceLocked")
        }
      />
      <Field
        name="currency"
        label={t("units.fields.currency")}
        value={values.currency ?? "EUR"}
        onChange={(v) => setValue("currency", v)}
      />
      <Field
        name="vatRate"
        label={t("units.fields.vatRate")}
        type="number"
        value={values.vatRate ?? ""}
        onChange={(v) => setValue("vatRate", v)}
      />

      <Field
        name="bedrooms"
        label={t("units.fields.bedrooms")}
        type="number"
        value={values.bedrooms ?? ""}
        onChange={(v) => setValue("bedrooms", v)}
        disabled={
          roomsApply &&
          countKind(
            rooms.map((room) => room.name),
            "bedroom",
          ) > 0
        }
        hint={
          roomsApply &&
          countKind(
            rooms.map((room) => room.name),
            "bedroom",
          ) > 0
            ? t("inventory.units.bedroomsFromRooms")
            : undefined
        }
      />

      <Field
        name="orientation"
        label={t("units.fields.orientation")}
        value={values.orientation ?? ""}
        onChange={(v) => setValue("orientation", v)}
      />

      <div className="space-y-1 sm:col-span-2">
        <label className="text-sm font-medium">{t("units.fields.publicDescription")}</label>
        <textarea
          className="min-h-20 w-full rounded-md border border-[var(--color-border)] bg-white px-3 py-2 text-sm"
          value={values.publicDescription ?? ""}
          onChange={(e) => setValue("publicDescription", e.target.value)}
        />
      </div>
      <div className="space-y-1 sm:col-span-2">
        <label className="text-sm font-medium">{t("units.fields.internalNotes")}</label>
        <textarea
          className="min-h-20 w-full rounded-md border border-[var(--color-border)] bg-white px-3 py-2 text-sm"
          value={values.internalNotes ?? ""}
          onChange={(e) => setValue("internalNotes", e.target.value)}
        />
      </div>

      {priceChanged ? (
        <div className="space-y-1 sm:col-span-2">
          <label className="text-sm font-medium">
            {t("inventory.units.priceChangeReason")} <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={priceChangeReason}
            onChange={(e) => setPriceChangeReason(e.target.value)}
            required
            className="h-11 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
            placeholder={t("inventory.units.priceChangePlaceholder")}
          />
          <p className="text-xs text-[var(--color-foreground-muted)]">
            {t("inventory.units.priceChangeHint")}
          </p>
        </div>
      ) : null}

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700 sm:col-span-2">
          {error}
        </div>
      ) : null}

      <FormActions sticky={variant === "embedded"} className="sm:col-span-2">
        <Button
          variant="outline"
          type="button"
          onClick={() => (onCancel ? onCancel() : router.back())}
          disabled={loading}
        >
          {t("inventory.discard")}
        </Button>
        <Button
          type="submit"
          loading={loading}
          disabled={priceChanged && priceChangeReason.trim().length === 0}
        >
          {isEdit ? t("common.saveChanges") : t("inventory.units.create")}
        </Button>
      </FormActions>
    </form>
  );

  if (variant === "embedded") return form;

  return (
    <Card>
      <CardContent className="p-4 sm:p-6">{form}</CardContent>
    </Card>
  );
}

function withListedFinal(initial?: Record<string, string>): Record<string, string> {
  const next: Record<string, string> = { type: "APARTMENT", currency: "EUR", ...(initial ?? {}) };
  const total = listedTotal(next.totalArea ?? "", next.pricePerSquareMeter ?? "");
  if (total != null) next.finalPrice = total;
  return next;
}

function listedTotal(areaRaw: string, perM2Raw: string): string | null {
  if (perM2Raw.trim() === "") return null;
  const area = Number(areaRaw.replace(",", "."));
  const perM2 = Number(perM2Raw.replace(",", "."));
  if (!Number.isFinite(area) || area <= 0 || !Number.isFinite(perM2)) return null;
  return (area * perM2).toFixed(2);
}

function moneyString(value: unknown): string {
  if (value == null || value === "") return "";
  const raw = typeof value === "number" ? String(value) : String(value);
  const amount = Number(raw);
  return Number.isFinite(amount) ? amount.toFixed(2) : "";
}

function Field({
  name,
  label,
  value,
  onChange,
  type = "text",
  required = false,
  errors,
  disabled = false,
  hint,
}: {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  errors?: string[];
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <div className="space-y-1">
      <label className="text-sm font-medium" htmlFor={name}>
        {label}
        {required ? <span className="text-red-500">*</span> : null}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        value={value}
        step={type === "number" ? "any" : undefined}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className="h-11 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm disabled:bg-neutral-100 disabled:text-neutral-500"
      />
      {hint ? <p className="text-xs text-[var(--color-foreground-muted)]">{hint}</p> : null}
      {errors?.map((msg, i) => (
        <p key={i} className="text-xs text-red-600">
          {msg}
        </p>
      ))}
    </div>
  );
}
