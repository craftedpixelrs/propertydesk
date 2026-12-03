"use client";

import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/components/app/i18n-provider";
import { apiClient, ApiClientError } from "@/lib/api-client";

export interface ViberSettingsView {
  enabled: boolean;
  senderName: string;
  senderPhone: string;
  hasToken: boolean;
  webhookUrl: string | null;
}

export function ViberSettingsCard(props: { initial: ViberSettingsView }) {
  const { t } = useI18n();
  const [enabled, setEnabled] = useState(props.initial.enabled);
  const [senderName, setSenderName] = useState(props.initial.senderName);
  const [senderPhone, setSenderPhone] = useState(props.initial.senderPhone);
  const [authToken, setAuthToken] = useState("");
  const [hasToken, setHasToken] = useState(props.initial.hasToken);
  const [webhookUrl, setWebhookUrl] = useState(props.initial.webhookUrl);
  const [testPhone, setTestPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const saved = await apiClient.put<ViberSettingsView>("/organization/viber", {
        enabled,
        senderName,
        senderPhone,
        ...(authToken.trim() ? { authToken: authToken.trim() } : {}),
      });
      setHasToken(saved.hasToken);
      setWebhookUrl(saved.webhookUrl);
      setAuthToken("");
      setMessage(t("deals.viber.saved"));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("errors.generic"));
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await apiClient.post("/organization/viber/test", { phone: testPhone });
      setMessage(t("deals.viber.testSent"));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("errors.generic"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">{t("deals.viber.title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-[var(--color-foreground-muted)]">{t("deals.viber.hint")}</p>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={enabled}
            disabled={busy}
            onChange={(event) => setEnabled(event.target.checked)}
          />
          {t("deals.viber.enabled")}
        </label>
        <Field label={t("deals.viber.senderName")}>
          <input
            className="w-full rounded-md border border-[var(--color-border)] px-3 py-2 text-sm"
            value={senderName}
            disabled={busy}
            onChange={(event) => setSenderName(event.target.value)}
          />
        </Field>
        <Field label={t("deals.viber.senderPhone")}>
          <input
            className="w-full rounded-md border border-[var(--color-border)] px-3 py-2 text-sm"
            value={senderPhone}
            disabled={busy}
            placeholder="+381..."
            onChange={(event) => setSenderPhone(event.target.value)}
          />
        </Field>
        <Field label={t("deals.viber.token")}>
          <input
            type="password"
            autoComplete="off"
            className="w-full rounded-md border border-[var(--color-border)] px-3 py-2 text-sm"
            value={authToken}
            disabled={busy}
            placeholder={hasToken ? t("deals.viber.tokenKeep") : ""}
            onChange={(event) => setAuthToken(event.target.value)}
          />
        </Field>
        <p className="text-xs text-[var(--color-foreground-muted)]">
          {hasToken ? t("deals.viber.tokenSet") : t("deals.viber.provider")}
        </p>
        {webhookUrl ? (
          <p className="break-all text-xs text-[var(--color-foreground-muted)]">
            {t("deals.viber.webhook")}: {webhookUrl}
          </p>
        ) : null}
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        {message ? <p className="text-sm text-emerald-700">{message}</p> : null}
        <Button size="sm" loading={busy} onClick={save}>
          {t("deals.viber.save")}
        </Button>
        <div className="flex flex-wrap items-end gap-2 border-t border-[var(--color-border)] pt-3">
          <Field label={t("deals.viber.testPhone")}>
            <input
              className="w-56 rounded-md border border-[var(--color-border)] px-3 py-2 text-sm"
              value={testPhone}
              disabled={busy}
              placeholder="+381..."
              onChange={(event) => setTestPhone(event.target.value)}
            />
          </Field>
          <Button size="sm" variant="outline" loading={busy} onClick={sendTest}>
            {t("deals.viber.test")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Field(props: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs text-[var(--color-foreground-muted)]">{props.label}</span>
      {props.children}
    </label>
  );
}
