"use client";

import * as React from "react";
import { X } from "lucide-react";

import { useI18n } from "@/components/app/i18n-provider";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { intlLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface ShareRecipient {
  id: string;
  name: string;
  email: string;
}

interface ShareRow {
  id: string;
  recipientName: string;
  recipientEmail: string;
  expiresAt: string | null;
  revokedAt: string | null;
  lastOpenedAt: string | null;
  createdAt: string;
}

function errorMessage(payload: unknown, fallback: string) {
  if (payload && typeof payload === "object" && "error" in payload) {
    const message = (payload as { error?: { message?: string } }).error?.message;
    if (message) return message;
  }
  return fallback;
}

export function ShareDocumentButton({
  documentId,
  fileName,
  members,
}: {
  documentId: string;
  fileName: string;
  members: ShareRecipient[];
}) {
  const { t, locale } = useI18n();
  const [open, setOpen] = React.useState(false);
  const [rows, setRows] = React.useState<ShareRow[]>([]);
  const [loadingList, setLoadingList] = React.useState(false);
  const [recipientUserId, setRecipientUserId] = React.useState(members[0]?.id ?? "");
  const [permanent, setPermanent] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [sentTo, setSentTo] = React.useState<string | null>(null);

  const when = (value: string) =>
    new Date(value).toLocaleString(intlLocale(locale), { timeZone: "Europe/Belgrade" });

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError(null);
    setSentTo(null);
    setLoadingList(true);
    void (async () => {
      try {
        const res = await fetch(`/api/v1/documents/${documentId}/share`);
        const payload = await res.json().catch(() => null);
        if (!res.ok) throw new Error(errorMessage(payload, t("ops.documents.shareFailed")));
        if (!cancelled) setRows(Array.isArray(payload?.data) ? payload.data : []);
      } catch (err) {
        if (!cancelled)
          setError(err instanceof Error ? err.message : t("ops.documents.shareFailed"));
      } finally {
        if (!cancelled) setLoadingList(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, documentId, t]);

  async function send() {
    if (!recipientUserId) return;
    setBusy(true);
    setError(null);
    setSentTo(null);
    try {
      const res = await fetch(`/api/v1/documents/${documentId}/share`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ recipientUserId, permanent }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(errorMessage(payload, t("ops.documents.shareFailed")));
      const created = payload?.data as ShareRow | undefined;
      if (created?.id) setRows((prev) => [created, ...prev.filter((row) => row.id !== created.id)]);
      setSentTo(created?.recipientEmail ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("ops.documents.shareFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function revoke(shareId: string) {
    if (!window.confirm(t("ops.documents.shareRevokeConfirm"))) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/documents/${documentId}/share/${shareId}`, {
        method: "DELETE",
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(errorMessage(payload, t("ops.documents.shareFailed")));
      const revokedAt =
        (payload?.data?.revokedAt as string | undefined) ?? new Date().toISOString();
      setRows((prev) => prev.map((row) => (row.id === shareId ? { ...row, revokedAt } : row)));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("ops.documents.shareFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-[var(--color-brand-700)] hover:underline"
        aria-haspopup="dialog"
      >
        {t("ops.documents.share")}
      </button>
      <Drawer direction="right" open={open} onOpenChange={setOpen} shouldScaleBackground={false}>
        <DrawerContent side="right" className="sm:max-w-md md:max-w-md">
          <DrawerHeader className="flex shrink-0 flex-row items-start justify-between gap-3 border-b border-[var(--color-border)] p-4 pr-3">
            <div className="min-w-0">
              <DrawerTitle>{t("ops.documents.shareTitle")}</DrawerTitle>
              <DrawerDescription className="truncate">{fileName}</DrawerDescription>
            </div>
            <DrawerClose asChild>
              <Button variant="ghost" size="icon" aria-label={t("common.close")}>
                <X className="size-5" />
              </Button>
            </DrawerClose>
          </DrawerHeader>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
            <p className="text-sm text-[var(--color-foreground-muted)]">
              {t("ops.documents.shareHint")}
            </p>

            {members.length === 0 ? (
              <p className="text-sm text-[var(--color-foreground-muted)]">
                {t("ops.documents.shareEmptyTeam")}
              </p>
            ) : (
              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-xs text-[var(--color-foreground-muted)]">
                    {t("ops.documents.shareRecipient")}
                  </span>
                  <select
                    value={recipientUserId}
                    onChange={(event) => setRecipientUserId(event.target.value)}
                    className="h-10 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
                  >
                    {members.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.name} ({member.email})
                      </option>
                    ))}
                  </select>
                </label>
                <div className="grid gap-2">
                  <Choice
                    checked={!permanent}
                    onSelect={() => setPermanent(false)}
                    label={t("ops.documents.share24h")}
                  />
                  <Choice
                    checked={permanent}
                    onSelect={() => setPermanent(true)}
                    label={t("ops.documents.sharePermanent")}
                  />
                </div>
                <Button className="w-full" loading={busy} onClick={send}>
                  {t("ops.documents.shareSend")}
                </Button>
              </div>
            )}

            {sentTo ? (
              <p className="text-sm text-emerald-700">
                {t("ops.documents.shareSent", { email: sentTo })}
              </p>
            ) : null}
            {error ? <p className="text-sm text-red-700">{error}</p> : null}

            <section className="space-y-2">
              <h3 className="text-xs font-medium tracking-wide text-[var(--color-foreground-muted)] uppercase">
                {t("ops.documents.shareHistory")}
              </h3>
              {loadingList ? (
                <p className="text-sm text-[var(--color-foreground-muted)]">
                  {t("common.updating")}
                </p>
              ) : rows.length === 0 ? (
                <p className="text-sm text-[var(--color-foreground-muted)]">
                  {t("ops.documents.shareNone")}
                </p>
              ) : (
                <ul className="space-y-2">
                  {rows.map((row) => {
                    const dead =
                      Boolean(row.revokedAt) ||
                      (row.expiresAt != null && new Date(row.expiresAt).getTime() <= Date.now());
                    return (
                      <li
                        key={row.id}
                        className="flex items-start justify-between gap-3 rounded-md border border-[var(--color-border)] px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium">{row.recipientName}</div>
                          <div className="truncate text-xs text-[var(--color-foreground-muted)]">
                            {row.recipientEmail}
                          </div>
                          <div className="mt-1 text-xs text-[var(--color-foreground-muted)]">
                            {row.revokedAt
                              ? t("ops.documents.shareRevoked")
                              : row.expiresAt
                                ? new Date(row.expiresAt).getTime() <= Date.now()
                                  ? t("ops.documents.shareExpired")
                                  : t("ops.documents.shareUntil", { when: when(row.expiresAt) })
                                : t("ops.documents.shareForever")}
                            {row.lastOpenedAt
                              ? ` · ${t("ops.documents.shareOpened", { when: when(row.lastOpenedAt) })}`
                              : ""}
                          </div>
                        </div>
                        {dead ? null : (
                          <button
                            type="button"
                            onClick={() => revoke(row.id)}
                            disabled={busy}
                            className="shrink-0 text-xs text-red-700 hover:underline disabled:opacity-50"
                          >
                            {t("ops.documents.shareRevoke")}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}

function Choice({
  checked,
  onSelect,
  label,
}: {
  checked: boolean;
  onSelect: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={checked}
      className={cn(
        "rounded-md border px-3 py-2 text-left text-sm",
        checked
          ? "border-[var(--color-brand-600)] bg-[var(--color-surface-inset)] font-medium"
          : "border-[var(--color-border)]",
      )}
    >
      {label}
    </button>
  );
}
