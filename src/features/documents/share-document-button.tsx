"use client";

import * as React from "react";

import { useI18n } from "@/components/app/i18n-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { intlLocale } from "@/lib/i18n";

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
    void (async () => {
      try {
        const res = await fetch(`/api/v1/documents/${documentId}/share`);
        const payload = await res.json().catch(() => null);
        if (!res.ok) throw new Error(errorMessage(payload, t("ops.documents.shareFailed")));
        if (!cancelled) setRows(Array.isArray(payload?.data) ? payload.data : []);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : t("ops.documents.shareFailed"));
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
      const revokedAt = (payload?.data?.revokedAt as string | undefined) ?? new Date().toISOString();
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
      >
        {t("ops.documents.share")}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("ops.documents.shareTitle")}</DialogTitle>
            <DialogDescription>
              {fileName}. {t("ops.documents.shareHint")}
            </DialogDescription>
          </DialogHeader>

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
              <fieldset className="space-y-2 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`share-${documentId}`}
                    checked={!permanent}
                    onChange={() => setPermanent(false)}
                  />
                  {t("ops.documents.share24h")}
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`share-${documentId}`}
                    checked={permanent}
                    onChange={() => setPermanent(true)}
                  />
                  {t("ops.documents.sharePermanent")}
                </label>
              </fieldset>
              <div className="flex justify-end">
                <Button size="sm" loading={busy} onClick={send}>
                  {t("ops.documents.shareSend")}
                </Button>
              </div>
            </div>
          )}

          {sentTo ? (
            <p className="text-sm text-emerald-700">{t("ops.documents.shareSent", { email: sentTo })}</p>
          ) : null}
          {error ? <p className="text-sm text-red-700">{error}</p> : null}

          <ul className="max-h-56 space-y-2 overflow-y-auto text-sm">
            {rows.length === 0 ? (
              <li className="text-[var(--color-foreground-muted)]">{t("ops.documents.shareNone")}</li>
            ) : (
              rows.map((row) => {
                const dead = Boolean(row.revokedAt) || (row.expiresAt != null && new Date(row.expiresAt).getTime() <= Date.now());
                return (
                  <li
                    key={row.id}
                    className="flex items-start justify-between gap-3 rounded-md border border-[var(--color-border)] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">
                        {row.recipientName}{" "}
                        <span className="font-normal text-[var(--color-foreground-muted)]">
                          {row.recipientEmail}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--color-foreground-muted)]">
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
              })
            )}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
