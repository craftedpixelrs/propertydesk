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
  PROJECT_EXPENSE_CATEGORIES,
  PROJECT_PARTY_KINDS,
  type ExpenseDto,
  type ExpensePaymentDto,
  type ProjectExpensesSummary,
  type ProjectPartyDto,
} from "@/lib/projects/ledger";

/**
 * Ekran Troškovi za jedan projekat. Vuče spisak stavki + agregate
 * preko REST-a kako bi dodavanje/brisanje bilo trenutno vidljivo bez
 * `router.refresh()` (koji bi zatvorio druge otvorene editore na
 * stranici projekta).
 */

export interface StepOption {
  id: string;
  label: string;
}

interface Props {
  projectId: string;
  canManage: boolean;
  defaultCurrency: string;
  steps: StepOption[];
  parties: ProjectPartyDto[];
}

type Category = (typeof PROJECT_EXPENSE_CATEGORIES)[number];

function safeFormatMoney(amount: string, currency: string): string {
  if ((SUPPORTED_CURRENCIES as readonly string[]).includes(currency)) {
    return formatMoney(amount, currency as SupportedCurrency);
  }
  return `${amount} ${currency}`;
}

export function ProjectCostsView({
  projectId,
  canManage,
  defaultCurrency,
  steps,
  parties: initialParties,
}: Props) {
  const t = useT();
  const router = useRouter();
  const [items, setItems] = useState<ExpenseDto[]>([]);
  const [summary, setSummary] = useState<ProjectExpensesSummary | null>(null);
  const [parties, setParties] = useState<ProjectPartyDto[]>(initialParties);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [openExpense, setOpenExpense] = useState<string | null>(null);
  const [newPartyOpen, setNewPartyOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.get<{
        items: ExpenseDto[];
        summary: ProjectExpensesSummary;
      }>(`/projects/${projectId}/expenses`);
      setItems(data.items);
      setSummary(data.summary);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    } finally {
      setLoading(false);
    }
  }, [projectId, t]);

  const reloadParties = useCallback(async () => {
    try {
      const data = await apiClient.get<{ items: ProjectPartyDto[] }>(`/project-parties`);
      setParties(data.items);
    } catch {
      // best effort — leave the current list
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onDeleteExpense(id: string) {
    if (!confirm(t("costs.deleteExpenseConfirm"))) return;
    try {
      await apiClient.delete(`/project-expenses/${id}`);
      await load();
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>{t("costs.title")}</CardTitle>
            <p className="mt-1 text-sm text-[var(--color-foreground-muted)]">
              {t("costs.subtitle")}
            </p>
          </div>
          {canManage ? (
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setNewPartyOpen((v) => !v)}>
                {t("costs.addParty")}
              </Button>
              <Button type="button" onClick={() => setAdding((v) => !v)}>
                {t("costs.addExpense")}
              </Button>
            </div>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4">
          {error ? <div className="text-sm text-red-700">{error}</div> : null}
          {summary && summary.grandTotals.length > 0 ? (
            <ul className="flex flex-wrap gap-3 text-sm">
              {summary.grandTotals.map((row) => (
                <li
                  key={row.currency}
                  className="rounded-md border border-[var(--color-border)] bg-slate-50 px-3 py-2"
                >
                  <div className="text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
                    {row.currency}
                  </div>
                  <div className="font-medium">{safeFormatMoney(row.grossTotal, row.currency)}</div>
                  <div className="text-xs text-[var(--color-foreground-muted)]">
                    {t("costs.totalPaid")}: {safeFormatMoney(row.paidTotal, row.currency)} ·{" "}
                    {t("costs.totalRemaining")}:{" "}
                    <span
                      className={
                        Number(row.remainingTotal) > 0 ? "text-amber-700" : "text-emerald-700"
                      }
                    >
                      {safeFormatMoney(row.remainingTotal, row.currency)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
          {summary && summary.byCategory.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
                  <tr>
                    <th className="px-3 py-2 text-left">{t("costs.category")}</th>
                    <th className="px-3 py-2 text-right">{t("costs.totalGross")}</th>
                    <th className="px-3 py-2 text-right">{t("costs.totalPaid")}</th>
                    <th className="px-3 py-2 text-right">{t("costs.totalRemaining")}</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.byCategory.map((row) => (
                    <tr key={`${row.category}-${row.currency}`}>
                      <td className="px-3 py-1.5">
                        {t(`costs.categories.${row.category}` as const)}
                        <span className="ml-2 text-xs text-[var(--color-foreground-muted)]">
                          · {row.currency} · {row.count}
                        </span>
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {safeFormatMoney(row.grossTotal, row.currency)}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {safeFormatMoney(row.paidTotal, row.currency)}
                      </td>
                      <td
                        className={`px-3 py-1.5 text-right tabular-nums ${
                          Number(row.remainingTotal) > 0 ? "text-amber-700" : "text-emerald-700"
                        }`}
                      >
                        {safeFormatMoney(row.remainingTotal, row.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {newPartyOpen && canManage ? (
        <PartyForm
          onDone={async () => {
            setNewPartyOpen(false);
            await reloadParties();
          }}
        />
      ) : null}

      {adding && canManage ? (
        <ExpenseForm
          projectId={projectId}
          defaultCurrency={defaultCurrency}
          parties={parties}
          steps={steps}
          onDone={async () => {
            setAdding(false);
            await load();
            router.refresh();
          }}
          onParties={reloadParties}
        />
      ) : null}

      {loading ? (
        <p className="text-sm text-[var(--color-foreground-muted)]">{t("common.loading")}</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-[var(--color-foreground-muted)]">{t("costs.empty")}</p>
      ) : (
        <ol className="space-y-2">
          {items.map((row) => (
            <ExpenseRow
              key={row.id}
              row={row}
              open={openExpense === row.id}
              onToggle={() => setOpenExpense(openExpense === row.id ? null : row.id)}
              canManage={canManage}
              onDelete={() => onDeleteExpense(row.id)}
              onReload={async () => {
                await load();
                router.refresh();
              }}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

function ExpenseRow({
  row,
  open,
  onToggle,
  canManage,
  onDelete,
  onReload,
}: {
  row: ExpenseDto;
  open: boolean;
  onToggle: () => void;
  canManage: boolean;
  onDelete: () => void;
  onReload: () => Promise<void>;
}) {
  const t = useT();
  const tone = row.isFullyPaid
    ? "border-emerald-200 hover:border-emerald-300"
    : row.isOverdue
      ? "border-red-200 hover:border-red-300"
      : "border-[var(--color-border)] hover:border-[var(--color-border-strong)]";
  return (
    <li className={`overflow-hidden rounded-lg border bg-[var(--color-surface)] shadow-sm ${tone}`}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left hover:bg-[var(--color-surface-inset)]"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="rounded-full border border-[var(--color-border)] px-2 py-0.5 text-xs text-[var(--color-foreground-muted)]">
              {t(`costs.categories.${row.category}` as const)}
            </span>
            <span className="font-medium">{row.description}</span>
            {row.partyName ? (
              <span className="text-xs text-[var(--color-foreground-muted)]">
                · {row.partyName}
              </span>
            ) : null}
            {row.invoiceNumber ? (
              <span className="text-xs text-[var(--color-foreground-muted)]">
                · {t("costs.invoiceNumber")}: {row.invoiceNumber}
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 text-xs text-[var(--color-foreground-muted)]">
            {row.invoiceDate ? (
              <>
                {t("costs.invoiceDate")}: {row.invoiceDate}
              </>
            ) : null}
            {row.dueDate ? (
              <>
                {" · "}
                {t("costs.dueDate")}: {row.dueDate}
              </>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="tabular-nums">{safeFormatMoney(row.grossAmount, row.currency)}</span>
          {row.isFullyPaid ? (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">
              {t("costs.fullyPaidLabel")}
            </span>
          ) : (
            <span className="text-xs text-[var(--color-foreground-muted)] tabular-nums">
              {t("costs.totalRemaining")}:{" "}
              <strong className="text-amber-700">
                {safeFormatMoney(row.remaining, row.currency)}
              </strong>
            </span>
          )}
          {row.isOverdue ? (
            <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-xs text-red-700">
              {t("costs.overdueLabel")}
            </span>
          ) : null}
          <span
            className="pd-chevron ml-1 inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--color-border)] bg-white text-xs text-[var(--color-foreground-muted)]"
            data-open={open ? "true" : "false"}
            aria-hidden
          >
            ▾
          </span>
        </div>
      </button>
      {open ? (
        <div className="pd-reveal space-y-3 border-t border-[var(--color-border)] bg-[var(--color-surface-inset)] px-4 py-3">
          <PaymentsList
            payments={row.payments}
            currency={row.currency}
            expenseId={row.id}
            canManage={canManage}
            onReload={onReload}
          />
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

function PaymentsList({
  payments,
  currency,
  expenseId,
  canManage,
  onReload,
}: {
  payments: ExpensePaymentDto[];
  currency: string;
  expenseId: string;
  canManage: boolean;
  onReload: () => Promise<void>;
}) {
  const t = useT();
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("BANK");
  const [reference, setReference] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onDelete(paymentId: string) {
    if (!confirm(t("costs.deletePaymentConfirm"))) return;
    try {
      await apiClient.delete(`/project-expense-payments/${paymentId}`);
      await onReload();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    }
  }

  async function onAdd() {
    if (!amount.trim()) return;
    setError(null);
    setSaving(true);
    try {
      await apiClient.post(`/project-expenses/${expenseId}/payments`, {
        paidAt,
        amount,
        currency,
        method,
        reference: reference.trim() || null,
      });
      setAmount("");
      setReference("");
      await onReload();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
        {t("costs.paymentsHeading")}
      </div>
      {payments.length === 0 ? (
        <p className="text-sm text-[var(--color-foreground-muted)]">{t("costs.paymentsEmpty")}</p>
      ) : (
        <ul className="space-y-1">
          {payments.map((p) => (
            <li
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--color-border)] px-3 py-2 text-sm"
            >
              <div className="min-w-0">
                <div className="font-medium tabular-nums">
                  {safeFormatMoney(p.amount, p.currency)}
                </div>
                <div className="text-xs text-[var(--color-foreground-muted)]">
                  {p.paidAt}
                  {p.method ? ` · ${p.method}` : ""}
                  {p.reference ? ` · ${p.reference}` : ""}
                </div>
              </div>
              {canManage ? (
                <Button type="button" variant="outline" size="sm" onClick={() => onDelete(p.id)}>
                  {t("common.delete")}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canManage ? (
        <div className="grid gap-2 sm:grid-cols-5">
          <input
            type="date"
            value={paidAt}
            onChange={(e) => setPaidAt(e.target.value)}
            className="h-10 rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
          />
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={t("costs.paymentAmount")}
            inputMode="decimal"
            className="h-10 rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
          />
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            className="h-10 rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
          >
            <option value="BANK">{t("costs.paymentMethods.BANK")}</option>
            <option value="CASH">{t("costs.paymentMethods.CASH")}</option>
            <option value="UNIT_SWAP">{t("costs.paymentMethods.UNIT_SWAP")}</option>
            <option value="OTHER">{t("costs.paymentMethods.OTHER")}</option>
          </select>
          <input
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder={t("costs.paymentReference")}
            className="h-10 rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
          />
          <Button type="button" onClick={onAdd} disabled={saving || !amount.trim()}>
            {saving ? t("common.saving") : t("costs.addPayment")}
          </Button>
        </div>
      ) : null}
      {error ? <div className="text-sm text-red-700">{error}</div> : null}
    </div>
  );
}

function ExpenseForm({
  projectId,
  defaultCurrency,
  parties,
  steps,
  onDone,
  onParties,
}: {
  projectId: string;
  defaultCurrency: string;
  parties: ProjectPartyDto[];
  steps: StepOption[];
  onDone: () => Promise<void>;
  onParties: () => Promise<void>;
}) {
  const t = useT();
  const [category, setCategory] = useState<Category>("OTHER");
  const [description, setDescription] = useState("");
  const [grossAmount, setGrossAmount] = useState("");
  const [currency, setCurrency] = useState(defaultCurrency);
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [partyId, setPartyId] = useState("");
  const [stepId, setStepId] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const partyOptions = useMemo(() => parties.filter((p) => !p.archivedAt), [parties]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiClient.post(`/projects/${projectId}/expenses`, {
        category,
        description: description.trim(),
        grossAmount,
        currency,
        invoiceNumber: invoiceNumber.trim() || null,
        invoiceDate: invoiceDate || null,
        dueDate: dueDate || null,
        partyId: partyId || null,
        stepId: stepId || null,
        notes: notes.trim() || null,
      });
      await onParties();
      await onDone();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("costs.addExpense")}</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2">
          <Field label={t("costs.category")}>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as Category)}
              className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
            >
              {PROJECT_EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`costs.categories.${c}` as const)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("costs.party")}>
            <select
              value={partyId}
              onChange={(e) => setPartyId(e.target.value)}
              className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
            >
              <option value="">{t("costs.noParty")}</option>
              {partyOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("costs.description")} className="sm:col-span-2">
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
              maxLength={500}
              className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
            />
          </Field>
          <Field label={t("costs.amount")}>
            <input
              value={grossAmount}
              onChange={(e) => setGrossAmount(e.target.value)}
              required
              inputMode="decimal"
              className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
            />
          </Field>
          <Field label={t("costs.currency")}>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("costs.invoiceNumber")}>
            <input
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              maxLength={120}
              className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
            />
          </Field>
          <Field label={t("costs.invoiceDate")}>
            <input
              type="date"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
            />
          </Field>
          <Field label={t("costs.dueDate")}>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
            />
          </Field>
          {steps.length > 0 ? (
            <Field label={t("costs.step")}>
              <select
                value={stepId}
                onChange={(e) => setStepId(e.target.value)}
                className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
              >
                <option value="">{t("costs.noStep")}</option>
                {steps.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          <Field label={t("common.notes")} className="sm:col-span-2">
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              maxLength={2000}
              className="w-full rounded-md border border-[var(--color-border)] bg-white px-3 py-2 text-sm"
            />
          </Field>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <Button type="submit" disabled={saving || !description.trim() || !grossAmount.trim()}>
              {saving ? t("common.saving") : t("common.save")}
            </Button>
            {error ? <span className="text-sm text-red-700">{error}</span> : null}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function PartyForm({ onDone }: { onDone: () => Promise<void> }) {
  const t = useT();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<(typeof PROJECT_PARTY_KINDS)[number]>("OTHER");
  const [taxId, setTaxId] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [iban, setIban] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiClient.post(`/project-parties`, {
        name: name.trim(),
        kind,
        taxId: taxId.trim() || null,
        email: email.trim() || null,
        phone: phone.trim() || null,
        iban: iban.trim() || null,
      });
      await onDone();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("costs.addParty")}</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2">
          <Field label={t("costs.partyName")} className="sm:col-span-2">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={200}
              className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
            />
          </Field>
          <Field label={t("costs.partyKind")}>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as (typeof PROJECT_PARTY_KINDS)[number])}
              className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
            >
              {PROJECT_PARTY_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`costs.kinds.${k}` as const)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("costs.partyTaxId")}>
            <input
              value={taxId}
              onChange={(e) => setTaxId(e.target.value)}
              maxLength={60}
              className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
            />
          </Field>
          <Field label={t("costs.partyEmail")}>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={200}
              className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
            />
          </Field>
          <Field label={t("costs.partyPhone")}>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              maxLength={60}
              className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
            />
          </Field>
          <Field label={t("costs.partyIban")}>
            <input
              value={iban}
              onChange={(e) => setIban(e.target.value)}
              maxLength={60}
              className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
            />
          </Field>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <Button type="submit" disabled={saving || !name.trim()}>
              {saving ? t("common.saving") : t("common.save")}
            </Button>
            {error ? <span className="text-sm text-red-700">{error}</span> : null}
          </div>
        </form>
      </CardContent>
    </Card>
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
