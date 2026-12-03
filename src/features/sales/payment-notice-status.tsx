"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { useI18n } from "@/components/app/i18n-provider";
import { apiClient, ApiClientError } from "@/lib/api-client";

export interface PaymentNoticeRow {
  kind: string;
  channel: string;
  status: string;
  deliveryStatus: string | null;
  error: string | null;
}

export function PaymentNoticeStatus(props: {
  paymentId: string;
  notices: PaymentNoticeRow[];
  canResend: boolean;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function resend(channel: "EMAIL" | "VIBER") {
    setBusy(channel);
    setError(null);
    try {
      await apiClient.post(`/payments/${props.paymentId}/notify`, { channel });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("errors.generic"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="sm:col-span-2 space-y-1">
      <ChannelLine
        label={t("deals.notices.email")}
        notice={pick(props.notices, "EMAIL")}
        empty={t("deals.notices.none")}
        canResend={props.canResend}
        busy={busy === "EMAIL"}
        onResend={() => resend("EMAIL")}
        resendLabel={t("deals.notices.resend")}
        sentLabel={t("deals.notices.sent")}
        failedLabel={t("deals.notices.failed")}
        sendingLabel={t("deals.notices.sending")}
        deliveredLabel={t("deals.notices.delivered")}
        seenLabel={t("deals.notices.seen")}
      />
      <ChannelLine
        label={t("deals.notices.viber")}
        notice={pick(props.notices, "VIBER")}
        empty={t("deals.notices.viberOff")}
        canResend={props.canResend}
        busy={busy === "VIBER"}
        onResend={() => resend("VIBER")}
        resendLabel={t("deals.notices.resend")}
        sentLabel={t("deals.notices.sent")}
        failedLabel={t("deals.notices.failed")}
        sendingLabel={t("deals.notices.sending")}
        deliveredLabel={t("deals.notices.delivered")}
        seenLabel={t("deals.notices.seen")}
      />
      {error ? <p className="text-xs text-red-700">{error}</p> : null}
    </div>
  );
}

function pick(notices: PaymentNoticeRow[], channel: string): PaymentNoticeRow | null {
  return (
    notices.find((row) => row.channel === channel && row.kind === "payment_reversal") ??
    notices.find((row) => row.channel === channel && row.kind === "payment_receipt") ??
    null
  );
}

function ChannelLine(props: {
  label: string;
  notice: PaymentNoticeRow | null;
  empty: string;
  canResend: boolean;
  busy: boolean;
  onResend: () => void;
  resendLabel: string;
  sentLabel: string;
  failedLabel: string;
  sendingLabel: string;
  deliveredLabel: string;
  seenLabel: string;
}) {
  const notice = props.notice;
  const state = !notice
    ? props.empty
    : notice.status === "FAILED"
      ? props.failedLabel
      : notice.status === "SENDING"
        ? props.sendingLabel
        : /seen/i.test(notice.deliveryStatus ?? "")
          ? props.seenLabel
          : /deliver/i.test(notice.deliveryStatus ?? "")
            ? props.deliveredLabel
            : props.sentLabel;
  return (
    <div className="text-xs text-[var(--color-foreground-muted)]">
      {props.label}: {state}
      {notice?.status === "FAILED" && notice.error ? ` - ${notice.error}` : ""}
      {props.canResend && notice?.status === "FAILED" ? (
        <>
          {" "}
          <Button size="sm" variant="outline" loading={props.busy} onClick={props.onResend}>
            {props.resendLabel}
          </Button>
        </>
      ) : null}
    </div>
  );
}
