"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useT } from "@/components/app/i18n-provider";
import { apiClient, ApiClientError } from "@/lib/api-client";
import { formatMoney } from "@/lib/formatters/money";
import type { SupportedCurrency } from "@/lib/constants/app";
import { SUPPORTED_CURRENCIES } from "@/lib/constants/app";
import {
  LAND_DEAL_TYPES,
  PARCEL_MORTGAGE_STATUSES,
  type LandDealDto,
  type ParcelDto,
} from "@/server/services/projects/land.service";
import type { ProjectPartyDto } from "@/server/services/projects/parties.service";

export interface UnitOption {
  id: string;
  label: string;
}

interface Props {
  projectId: string;
  canManage: boolean;
  defaultCurrency: string;
  parties: ProjectPartyDto[];
  units: UnitOption[];
}

type DealType = (typeof LAND_DEAL_TYPES)[number];

function safeFormatMoney(amount: string, currency: string): string {
  if ((SUPPORTED_CURRENCIES as readonly string[]).includes(currency)) {
    return formatMoney(amount, currency as SupportedCurrency);
  }
  return `${amount} ${currency}`;
}

export function ProjectLandView({ projectId, canManage, defaultCurrency, parties, units }: Props) {
  const t = useT();
  const router = useRouter();
  const [parcels, setParcels] = useState<ParcelDto[]>([]);
  const [deals, setDeals] = useState<LandDealDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addingParcel, setAddingParcel] = useState(false);
  const [addingDeal, setAddingDeal] = useState(false);
  const [openDeal, setOpenDeal] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [parcelsData, dealsData] = await Promise.all([
        apiClient.get<{ items: ParcelDto[] }>(`/projects/${projectId}/parcels`),
        apiClient.get<{ items: LandDealDto[] }>(`/projects/${projectId}/land-deals`),
      ]);
      setParcels(parcelsData.items);
      setDeals(dealsData.items);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    } finally {
      setLoading(false);
    }
  }, [projectId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const sellerParties = useMemo(
    () => parties.filter((p) => !p.archivedAt && (p.kind === "SELLER" || p.kind === "OTHER")),
    [parties],
  );

  async function onDeleteParcel(id: string) {
    if (!confirm(t("land.deleteParcelConfirm"))) return;
    try {
      await apiClient.delete(`/project-parcels/${id}`);
      await load();
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    }
  }

  async function onDeleteDeal(id: string) {
    if (!confirm(t("land.deleteDealConfirm"))) return;
    try {
      await apiClient.delete(`/land-deals/${id}`);
      await load();
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("land.title")}</CardTitle>
          <p className="mt-1 text-sm text-[var(--color-foreground-muted)]">{t("land.subtitle")}</p>
        </CardHeader>
        <CardContent className="space-y-3">
          {error ? <div className="text-sm text-red-700">{error}</div> : null}
          <div className="flex items-center justify-between">
            <div className="text-sm font-medium">{t("land.parcelsTitle")}</div>
            {canManage ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setAddingParcel((v) => !v)}
              >
                {t("land.addParcel")}
              </Button>
            ) : null}
          </div>
          {addingParcel && canManage ? (
            <ParcelForm
              projectId={projectId}
              defaultCurrency={defaultCurrency}
              onDone={async () => {
                setAddingParcel(false);
                await load();
                router.refresh();
              }}
            />
          ) : null}
          {loading ? (
            <p className="text-sm text-[var(--color-foreground-muted)]">{t("common.loading")}</p>
          ) : parcels.length === 0 ? (
            <p className="text-sm text-[var(--color-foreground-muted)]">{t("land.parcelsEmpty")}</p>
          ) : (
            <ul className="space-y-2">
              {parcels.map((p) => (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--color-border)] bg-white px-3 py-2 text-sm"
                >
                  <div className="min-w-0">
                    <div className="font-medium">{p.cadastreNumber}</div>
                    <div className="text-xs text-[var(--color-foreground-muted)]">
                      {p.cadastralMunicipality ? `${p.cadastralMunicipality} · ` : ""}
                      {p.area ? `${p.area} m² · ` : ""}
                      {p.address ?? ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-xs ${
                        p.mortgageStatus === "ACTIVE"
                          ? "border-amber-200 bg-amber-50 text-amber-800"
                          : p.mortgageStatus === "RELEASED"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-[var(--color-border)] text-[var(--color-foreground-muted)]"
                      }`}
                    >
                      {t(`land.mortgageStatuses.${p.mortgageStatus}` as const)}
                      {p.mortgageAmount
                        ? ` · ${safeFormatMoney(p.mortgageAmount, p.mortgageCurrency)}`
                        : ""}
                    </span>
                    {canManage ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => onDeleteParcel(p.id)}
                      >
                        {t("common.delete")}
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <CardTitle>{t("land.dealsTitle")}</CardTitle>
          {canManage ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAddingDeal((v) => !v)}
            >
              {t("land.addDeal")}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3">
          {addingDeal && canManage ? (
            <DealForm
              projectId={projectId}
              defaultCurrency={defaultCurrency}
              sellerParties={sellerParties}
              parcels={parcels}
              onDone={async () => {
                setAddingDeal(false);
                await load();
                router.refresh();
              }}
            />
          ) : null}
          {deals.length === 0 ? (
            <p className="text-sm text-[var(--color-foreground-muted)]">{t("land.dealsEmpty")}</p>
          ) : (
            <ul className="space-y-2">
              {deals.map((deal) => (
                <DealCard
                  key={deal.id}
                  deal={deal}
                  open={openDeal === deal.id}
                  onToggle={() => setOpenDeal(openDeal === deal.id ? null : deal.id)}
                  canManage={canManage}
                  units={units}
                  onReload={async () => {
                    await load();
                    router.refresh();
                  }}
                  onDelete={() => onDeleteDeal(deal.id)}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function DealCard({
  deal,
  open,
  onToggle,
  canManage,
  units,
  onReload,
  onDelete,
}: {
  deal: LandDealDto;
  open: boolean;
  onToggle: () => void;
  canManage: boolean;
  units: UnitOption[];
  onReload: () => Promise<void>;
  onDelete: () => void;
}) {
  const t = useT();
  return (
    <li className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)]">
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
        role="button"
        tabIndex={0}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggle();
          }
        }}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{deal.sellerPartyName}</span>
            <span className="rounded-full border border-[var(--color-border)] px-2 py-0.5 text-xs text-[var(--color-foreground-muted)]">
              {t(`land.dealTypes.${deal.dealType}` as const)}
            </span>
            {deal.parcelLabel ? (
              <span className="text-xs text-[var(--color-foreground-muted)]">
                · {t("land.parcel")}: {deal.parcelLabel}
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 text-xs text-[var(--color-foreground-muted)]">
            {deal.signedAt ? (
              <>
                {t("land.signedAt")}: {deal.signedAt}
              </>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {deal.cashAmount ? (
            <span className="tabular-nums">
              {safeFormatMoney(deal.cashAmount, deal.cashCurrency)}
              <span className="ml-1 text-xs text-[var(--color-foreground-muted)]">
                · {t("land.cashPaid")}: {safeFormatMoney(deal.cashPaid, deal.cashCurrency)}
              </span>
            </span>
          ) : null}
          {deal.fullyPaidCashPart && deal.fullyHandedOverSwapPart ? (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">
              {t("land.fullyPaidBadge")}
            </span>
          ) : null}
        </div>
      </div>
      {open ? (
        <div className="space-y-3 border-t border-[var(--color-border)] px-3 py-3">
          <SwapsPanel deal={deal} canManage={canManage} units={units} onReload={onReload} />
          {canManage ? (
            <div className="flex justify-end">
              <Button type="button" variant="outline" size="sm" onClick={onDelete}>
                {t("common.delete")}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function SwapsPanel({
  deal,
  canManage,
  units,
  onReload,
}: {
  deal: LandDealDto;
  canManage: boolean;
  units: UnitOption[];
  onReload: () => Promise<void>;
}) {
  const t = useT();
  const [unitId, setUnitId] = useState("");
  const [agreedValue, setAgreedValue] = useState("");
  const [currency, setCurrency] = useState(deal.cashCurrency);
  const [handedOverAt, setHandedOverAt] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onAdd() {
    if (!unitId || !agreedValue.trim()) return;
    setError(null);
    setSaving(true);
    try {
      await apiClient.post(`/land-deals/${deal.id}/swaps`, {
        unitId,
        agreedValue,
        currency,
        handedOverAt: handedOverAt || null,
      });
      setUnitId("");
      setAgreedValue("");
      setHandedOverAt("");
      await onReload();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    } finally {
      setSaving(false);
    }
  }

  async function onMarkHandedOver(swapId: string) {
    try {
      await apiClient.patch(`/land-deal-swaps/${swapId}`, {
        handedOverAt: new Date().toISOString().slice(0, 10),
      });
      await onReload();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    }
  }

  async function onRemove(swapId: string) {
    if (!confirm(t("common.remove") + "?")) return;
    try {
      await apiClient.delete(`/land-deal-swaps/${swapId}`);
      await onReload();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    }
  }

  return (
    <div className="space-y-2">
      <div className="text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
        {t("land.swapsHeading")}
      </div>
      {deal.swaps.length === 0 ? (
        <p className="text-sm text-[var(--color-foreground-muted)]">{t("land.swapsEmpty")}</p>
      ) : (
        <ul className="space-y-1">
          {deal.swaps.map((swap) => (
            <li
              key={swap.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--color-border)] bg-white px-3 py-2 text-sm"
            >
              <div className="min-w-0">
                <div className="font-medium">{swap.unitCode}</div>
                <div className="text-xs text-[var(--color-foreground-muted)] tabular-nums">
                  {safeFormatMoney(swap.agreedValue, swap.currency)}
                  {swap.handedOverAt ? ` · ${t("land.handedOverAt")}: ${swap.handedOverAt}` : ""}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {swap.handedOverAt ? (
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">
                    {t("land.handedOverBadge")}
                  </span>
                ) : (
                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs text-amber-800">
                    {t("land.pendingHandoverBadge")}
                  </span>
                )}
                {canManage ? (
                  <>
                    {!swap.handedOverAt ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => onMarkHandedOver(swap.id)}
                      >
                        {t("land.handedOverBadge")}
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onRemove(swap.id)}
                    >
                      {t("land.removeSwap")}
                    </Button>
                  </>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      {canManage ? (
        <div className="grid gap-2 sm:grid-cols-5">
          <select
            value={unitId}
            onChange={(e) => setUnitId(e.target.value)}
            className="h-10 rounded-md border border-[var(--color-border)] bg-white px-3 text-sm sm:col-span-2"
          >
            <option value="">{t("land.unit")}</option>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label}
              </option>
            ))}
          </select>
          <input
            value={agreedValue}
            onChange={(e) => setAgreedValue(e.target.value)}
            placeholder={t("land.agreedValue")}
            inputMode="decimal"
            className="h-10 rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
          />
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className="h-10 rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
          >
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={handedOverAt}
            onChange={(e) => setHandedOverAt(e.target.value)}
            className="h-10 rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
          />
          <Button
            type="button"
            onClick={onAdd}
            disabled={saving || !unitId || !agreedValue.trim()}
            className="sm:col-span-5"
          >
            {saving ? t("common.saving") : t("land.addSwap")}
          </Button>
        </div>
      ) : null}
      {error ? <div className="text-sm text-red-700">{error}</div> : null}
    </div>
  );
}

function ParcelForm({
  projectId,
  defaultCurrency,
  onDone,
}: {
  projectId: string;
  defaultCurrency: string;
  onDone: () => Promise<void>;
}) {
  const t = useT();
  const [cadastreNumber, setCadastreNumber] = useState("");
  const [cadastralMunicipality, setCadastralMunicipality] = useState("");
  const [area, setArea] = useState("");
  const [address, setAddress] = useState("");
  const [mortgageStatus, setMortgageStatus] =
    useState<(typeof PARCEL_MORTGAGE_STATUSES)[number]>("NONE");
  const [mortgageHolder, setMortgageHolder] = useState("");
  const [mortgageAmount, setMortgageAmount] = useState("");
  const [mortgageCurrency, setMortgageCurrency] = useState(defaultCurrency);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiClient.post(`/projects/${projectId}/parcels`, {
        cadastreNumber: cadastreNumber.trim(),
        cadastralMunicipality: cadastralMunicipality.trim() || null,
        area: area.trim() || null,
        address: address.trim() || null,
        mortgageStatus,
        mortgageHolder: mortgageHolder.trim() || null,
        mortgageAmount: mortgageAmount.trim() || null,
        mortgageCurrency,
      });
      await onDone();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="grid gap-3 rounded-md border border-[var(--color-border)] bg-slate-50 p-3 sm:grid-cols-2"
    >
      <Field label={t("land.cadastreNumber")} className="sm:col-span-2">
        <input
          value={cadastreNumber}
          onChange={(e) => setCadastreNumber(e.target.value)}
          required
          maxLength={120}
          className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
        />
      </Field>
      <Field label={t("land.cadastralMunicipality")}>
        <input
          value={cadastralMunicipality}
          onChange={(e) => setCadastralMunicipality(e.target.value)}
          maxLength={200}
          className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
        />
      </Field>
      <Field label={t("land.area")}>
        <input
          value={area}
          onChange={(e) => setArea(e.target.value)}
          inputMode="decimal"
          className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
        />
      </Field>
      <Field label={t("land.address")} className="sm:col-span-2">
        <input
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          maxLength={500}
          className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
        />
      </Field>
      <Field label={t("land.mortgageStatus")}>
        <select
          value={mortgageStatus}
          onChange={(e) =>
            setMortgageStatus(e.target.value as (typeof PARCEL_MORTGAGE_STATUSES)[number])
          }
          className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
        >
          {PARCEL_MORTGAGE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`land.mortgageStatuses.${s}` as const)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("land.mortgageHolder")}>
        <input
          value={mortgageHolder}
          onChange={(e) => setMortgageHolder(e.target.value)}
          maxLength={200}
          className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
        />
      </Field>
      <Field label={t("land.mortgageAmount")}>
        <input
          value={mortgageAmount}
          onChange={(e) => setMortgageAmount(e.target.value)}
          inputMode="decimal"
          className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
        />
      </Field>
      <Field label={t("land.mortgageCurrency")}>
        <select
          value={mortgageCurrency}
          onChange={(e) => setMortgageCurrency(e.target.value)}
          className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
        >
          {SUPPORTED_CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </Field>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <Button type="submit" disabled={saving || !cadastreNumber.trim()}>
          {saving ? t("common.saving") : t("common.save")}
        </Button>
        {error ? <span className="text-sm text-red-700">{error}</span> : null}
      </div>
    </form>
  );
}

function DealForm({
  projectId,
  defaultCurrency,
  sellerParties,
  parcels,
  onDone,
}: {
  projectId: string;
  defaultCurrency: string;
  sellerParties: ProjectPartyDto[];
  parcels: ParcelDto[];
  onDone: () => Promise<void>;
}) {
  const t = useT();
  const [sellerPartyId, setSellerPartyId] = useState("");
  const [parcelId, setParcelId] = useState("");
  const [dealType, setDealType] = useState<DealType>("CASH");
  const [cashAmount, setCashAmount] = useState("");
  const [cashCurrency, setCashCurrency] = useState(defaultCurrency);
  const [signedAt, setSignedAt] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiClient.post(`/projects/${projectId}/land-deals`, {
        sellerPartyId,
        parcelId: parcelId || null,
        dealType,
        cashAmount: dealType === "SWAP" ? null : cashAmount.trim() || null,
        cashCurrency,
        signedAt: signedAt || null,
      });
      await onDone();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="grid gap-3 rounded-md border border-[var(--color-border)] bg-slate-50 p-3 sm:grid-cols-2"
    >
      <Field label={t("land.seller")}>
        <select
          value={sellerPartyId}
          onChange={(e) => setSellerPartyId(e.target.value)}
          required
          className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
        >
          <option value="">—</option>
          {sellerParties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("land.parcel")}>
        <select
          value={parcelId}
          onChange={(e) => setParcelId(e.target.value)}
          className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
        >
          <option value="">{t("land.noParcel")}</option>
          {parcels.map((p) => (
            <option key={p.id} value={p.id}>
              {p.cadastreNumber}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("land.dealType")}>
        <select
          value={dealType}
          onChange={(e) => setDealType(e.target.value as DealType)}
          className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
        >
          {LAND_DEAL_TYPES.map((k) => (
            <option key={k} value={k}>
              {t(`land.dealTypes.${k}` as const)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("land.signedAt")}>
        <input
          type="date"
          value={signedAt}
          onChange={(e) => setSignedAt(e.target.value)}
          className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
        />
      </Field>
      {dealType !== "SWAP" ? (
        <>
          <Field label={t("land.cashAmount")}>
            <input
              value={cashAmount}
              onChange={(e) => setCashAmount(e.target.value)}
              inputMode="decimal"
              className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
            />
          </Field>
          <Field label={t("costs.currency")}>
            <select
              value={cashCurrency}
              onChange={(e) => setCashCurrency(e.target.value)}
              className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
        </>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <Button type="submit" disabled={saving || !sellerPartyId}>
          {saving ? t("common.saving") : t("common.save")}
        </Button>
        {error ? <span className="text-sm text-red-700">{error}</span> : null}
      </div>
    </form>
  );
}

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`block space-y-1 ${className ?? ""}`}>
      <span className="text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
        {label}
      </span>
      {children}
    </label>
  );
}
