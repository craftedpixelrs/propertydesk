"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";

import { useI18n } from "@/components/app/i18n-provider";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Skeleton } from "@/components/ui/skeleton";
import { apiClient } from "@/lib/api-client";
import { APP_TIMEZONE } from "@/lib/constants/app";
import { formatDate, formatMoney } from "@/lib/formatters";
import type { SupportedCurrency } from "@/lib/constants/app";
import { enumLabel, type TranslationKey } from "@/lib/i18n";

interface BuyerPreview {
  id: string;
  firstName: string;
  lastName: string;
  legalName: string | null;
  status: string;
  phone: string | null;
  secondaryPhone: string | null;
  email: string | null;
  source: string | null;
  notes: string | null;
  entityType: string;
  addressLine1: string | null;
  city: string | null;
  createdAt: string;
  assignedUser: { name: string } | null;
  kycChecklist: {
    idFrontOk: boolean;
    idBackOk: boolean;
    addressProofOk: boolean;
    taxCertOk: boolean;
  } | null;
  activities: Array<{
    id: string;
    type: string;
    description: string | null;
    occurredAt: string;
    actor: { name: string } | null;
  }>;
  reservations: Array<{
    id: string;
    status: string;
    createdAt: string;
    unit: { code: string } | null;
    project: { name: string } | null;
  }>;
  sales: Array<{
    id: string;
    status: string;
    currency: string;
    listPrice: string | number;
    finalPrice: string | number;
    unit: { code: string } | null;
    project: { name: string } | null;
  }>;
}

export function BuyerPreviewButton({
  buyer,
}: {
  buyer: {
    id: string;
    firstName: string;
    lastName: string;
    legalName: string | null;
  } | null;
}) {
  const [open, setOpen] = useState(false);
  if (!buyer) return <span className="text-[var(--color-foreground-muted)]">-</span>;
  const name = buyer.legalName?.trim() || `${buyer.firstName} ${buyer.lastName}`.trim();

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-left text-[var(--color-brand-700)] hover:underline"
        aria-haspopup="dialog"
      >
        {name}
      </button>
      <BuyerPreviewDrawer buyerId={buyer.id} name={name} open={open} onOpenChange={setOpen} />
    </>
  );
}

function BuyerPreviewDrawer({
  buyerId,
  name,
  open,
  onOpenChange,
}: {
  buyerId: string;
  name: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, locale } = useI18n();
  const [buyer, setBuyer] = useState<BuyerPreview | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setBuyer(null);
    setError(false);
    apiClient
      .get<BuyerPreview>(`/buyers/${buyerId}`)
      .then((data) => {
        if (!cancelled) setBuyer(data);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open, buyerId]);

  const kyc = buyer?.kycChecklist;
  const kycFlags =
    buyer?.entityType === "LEGAL"
      ? [kyc?.idFrontOk, kyc?.addressProofOk, kyc?.taxCertOk]
      : [kyc?.idFrontOk, kyc?.idBackOk, kyc?.addressProofOk];
  const kycComplete = Boolean(kyc) && kycFlags.every(Boolean);

  return (
    <Drawer direction="right" open={open} onOpenChange={onOpenChange} shouldScaleBackground={false}>
      <DrawerContent side="right" className="sm:max-w-md md:max-w-md">
        <DrawerHeader className="flex shrink-0 flex-row items-start justify-between gap-3 border-b border-[var(--color-border)] p-4 pr-3">
          <div className="min-w-0 space-y-1">
            <DrawerTitle className="truncate">{name}</DrawerTitle>
            <DrawerDescription>
              {buyer
                ? t("crm.buyers.statusAssigned", {
                    status: enumLabel("buyer", buyer.status, t),
                    name: buyer.assignedUser?.name ?? "-",
                  })
                : t("crm.buyers.contact")}
            </DrawerDescription>
          </div>
          <DrawerClose asChild>
            <Button variant="ghost" size="icon" aria-label={t("common.close")}>
              <X className="size-5" />
            </Button>
          </DrawerClose>
        </DrawerHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
          {error ? (
            <p className="text-sm text-[var(--color-foreground-muted)]">
              {t("crm.buyers.previewError")}
            </p>
          ) : !buyer ? (
            <div className="space-y-3">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : (
            <>
              <section className="space-y-2 text-sm">
                <h3 className="text-xs font-medium tracking-wide text-[var(--color-foreground-muted)] uppercase">
                  {t("crm.buyers.contact")}
                </h3>
                <Row label={t("common.phone")} value={buyer.phone || "-"} />
                {buyer.secondaryPhone ? (
                  <Row label={t("crm.buyers.secondaryPhone")} value={buyer.secondaryPhone} />
                ) : null}
                <Row label={t("common.email")} value={buyer.email || "-"} />
                <Row label={t("crm.buyers.source")} value={buyer.source || "-"} />
                <Row
                  label={t("crm.buyers.city")}
                  value={[buyer.city, buyer.addressLine1].filter(Boolean).join(", ") || "-"}
                />
                <Row
                  label={t("crm.buyers.created")}
                  value={formatDate(buyer.createdAt, APP_TIMEZONE, locale)}
                />
                <Row
                  label={t("crm.buyers.kyc")}
                  value={kycComplete ? t("crm.buyers.kycComplete") : t("crm.buyers.kycIncomplete")}
                />
              </section>

              {buyer.notes ? (
                <section className="space-y-1">
                  <h3 className="text-xs font-medium tracking-wide text-[var(--color-foreground-muted)] uppercase">
                    {t("crm.form.note")}
                  </h3>
                  <p className="text-sm whitespace-pre-wrap">{buyer.notes}</p>
                </section>
              ) : null}

              <section className="space-y-2">
                <h3 className="text-xs font-medium tracking-wide text-[var(--color-foreground-muted)] uppercase">
                  {t("crm.buyers.purchased")}
                </h3>
                {(buyer.sales ?? []).length === 0 ? (
                  <p className="text-sm text-[var(--color-foreground-muted)]">
                    {t("crm.buyers.noPurchases")}
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--color-border)] text-sm">
                    {(buyer.sales ?? []).map((sale) => (
                      <li key={sale.id} className="space-y-1 py-2">
                        <Link
                          href={`/prodaje/${sale.id}`}
                          className="text-[var(--color-brand-700)] hover:underline"
                        >
                          {sale.unit?.code ?? "-"}
                          {sale.project?.name ? ` · ${sale.project.name}` : ""}
                        </Link>
                        <p className="text-xs text-[var(--color-foreground-muted)]">
                          {t("crm.buyers.lockedPrice")}:{" "}
                          {previewMoney(sale.listPrice, sale.currency)}
                          {" · "}
                          {t("crm.buyers.agreedPrice")}:{" "}
                          {previewMoney(sale.finalPrice, sale.currency)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="space-y-2">
                <h3 className="text-xs font-medium tracking-wide text-[var(--color-foreground-muted)] uppercase">
                  {t("nav.reservations")}
                </h3>
                {buyer.reservations.length === 0 ? (
                  <p className="text-sm text-[var(--color-foreground-muted)]">
                    {t("ui.dashboard.noReservations")}
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--color-border)] text-sm">
                    {buyer.reservations.map((reservation) => (
                      <li
                        key={reservation.id}
                        className="flex items-center justify-between gap-3 py-2"
                      >
                        <Link
                          href={`/rezervacije/${reservation.id}`}
                          className="text-[var(--color-brand-700)] hover:underline"
                        >
                          {reservation.unit?.code ?? "-"}
                          {reservation.project?.name ? ` · ${reservation.project.name}` : ""}
                        </Link>
                        <span className="shrink-0 text-xs text-[var(--color-foreground-muted)]">
                          {enumLabel("reservation", reservation.status, t)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="space-y-2">
                <h3 className="text-xs font-medium tracking-wide text-[var(--color-foreground-muted)] uppercase">
                  {t("crm.buyers.activities")}
                </h3>
                {buyer.activities.length === 0 ? (
                  <p className="text-sm text-[var(--color-foreground-muted)]">
                    {t("crm.buyers.noActivities")}
                  </p>
                ) : (
                  <ul className="space-y-2 text-sm">
                    {buyer.activities.slice(0, 8).map((activity) => (
                      <li key={activity.id}>
                        <div className="font-medium">
                          {t(`crm.activityType.${activity.type}` as TranslationKey)}
                          {activity.actor ? ` · ${activity.actor.name}` : ""}
                        </div>
                        {activity.description ? (
                          <p className="text-[var(--color-foreground-muted)]">
                            {activity.description}
                          </p>
                        ) : null}
                        <p className="text-xs text-[var(--color-foreground-muted)]">
                          {formatDate(activity.occurredAt, APP_TIMEZONE, locale)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>

        <DrawerFooter className="border-t border-[var(--color-border)]">
          <Button asChild>
            <Link href={`/kupci/${buyerId}`}>{t("crm.buyers.openProfile")}</Link>
          </Button>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}

function previewMoney(value: string | number, currency: string): string {
  if (currency === "EUR" || currency === "RSD") {
    return formatMoney(value, currency as SupportedCurrency);
  }
  return `${value} ${currency}`;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-[var(--color-foreground-muted)]">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}
