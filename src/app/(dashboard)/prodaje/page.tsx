import Link from "next/link";
import type { SaleStatus } from "@prisma/client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { loadUserContext, requireTenantPage } from "@/server/auth/context";
import { formatDate, formatMoney } from "@/lib/formatters";
import { SUPPORTED_CURRENCIES, type SupportedCurrency } from "@/lib/constants/app";
import { SalesBoard } from "@/features/board/sales-board";
import { SalesFilterBar, type SalesFilterValues } from "@/features/sales/sales-filter-bar";
import { listProjects } from "@/server/services/projects.service";
import { listMembers } from "@/server/services/organization-admin.service";
import {
  listSales,
  listSalesBoard,
  parseSaleAmount,
  parseSaleDayBound,
  type SalesListFilters,
} from "@/server/services/sales/sales.service";
import { createT, enumLabel, type TranslateFn } from "@/lib/i18n";

export const dynamic = "force-dynamic";

const SALE_STATUSES: SaleStatus[] = [
  "DRAFT",
  "PRE_CONTRACT",
  "CONTRACTED",
  "PAYMENT_IN_PROGRESS",
  "PAID",
  "HANDED_OVER",
  "CANCELED",
];

const STATUS_TONE: Record<SaleStatus, string> = {
  DRAFT: "bg-neutral-200 text-neutral-700",
  PRE_CONTRACT: "bg-amber-100 text-amber-700",
  CONTRACTED: "bg-indigo-100 text-indigo-700",
  PAYMENT_IN_PROGRESS: "bg-sky-100 text-sky-700",
  PAID: "bg-emerald-100 text-emerald-700",
  HANDED_OVER: "bg-emerald-200 text-emerald-800",
  CANCELED: "bg-rose-100 text-rose-700",
};

function saleStatusLabel(status: string, t: TranslateFn): string {
  return enumLabel("sale", status === "PRE_CONTRACT" ? "PRECONTRACT" : status, t);
}

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function readParam(raw: string | string[] | undefined): string | undefined {
  return Array.isArray(raw) ? raw[0] : raw;
}

export default async function ProdajePage({ searchParams }: PageProps) {
  const ctx = await loadUserContext();
  requireTenantPage(ctx, { permission: "sale.read", orgType: "INVESTOR" });

  const t = createT(ctx.user.locale);
  const sp = await searchParams;
  const view = readParam(sp.view) === "board" ? "board" : "list";
  const status = SALE_STATUSES.find((value) => value === readParam(sp.status));
  const currencyRaw = readParam(sp.currency);
  const currency = SUPPORTED_CURRENCIES.find((value) => value === currencyRaw);
  const sourceRaw = readParam(sp.source);
  const sourceType = sourceRaw === "INTERNAL" || sourceRaw === "AGENCY" ? sourceRaw : undefined;
  const filters: SalesListFilters = {
    status: status ? [status] : undefined,
    projectId: readParam(sp.projectId),
    search: readParam(sp.q),
    currency,
    sourceType,
    responsibleUserId: readParam(sp.responsibleUserId),
    createdFrom: parseSaleDayBound(readParam(sp.dateFrom), "start"),
    createdTo: parseSaleDayBound(readParam(sp.dateTo), "end"),
    amountMin: parseSaleAmount(readParam(sp.amountFrom)),
    amountMax: parseSaleAmount(readParam(sp.amountTo)),
  };
  const filterValues: SalesFilterValues = {
    q: readParam(sp.q) ?? "",
    status: status ?? "",
    projectId: readParam(sp.projectId) ?? "",
    currency: currency ?? "",
    source: sourceType ?? "",
    responsibleUserId: readParam(sp.responsibleUserId) ?? "",
    dateFrom: readParam(sp.dateFrom) ?? "",
    dateTo: readParam(sp.dateTo) ?? "",
    amountFrom: readParam(sp.amountFrom) ?? "",
    amountTo: readParam(sp.amountTo) ?? "",
    view,
  };
  const page = Number(readParam(sp.page) ?? "1") || 1;
  const pageSize = 20;
  const [{ items: projects }, members] = await Promise.all([
    listProjects({
      organizationId: ctx.activeOrganization.id,
      page: 1,
      pageSize: 100,
      activeOnly: true,
    }),
    listMembers(ctx.activeOrganization.id),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("nav.sales")}</h1>
          <p className="text-sm text-[var(--color-foreground-muted)]">
            {t("deals.sales.subtitle")}
          </p>
        </div>
        <ViewSwitcher view={view} filters={filterValues} t={t} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("common.filter")}</CardTitle>
        </CardHeader>
        <CardContent>
          <SalesFilterBar
            values={filterValues}
            projects={projects.map((project) => ({ id: project.id, name: project.name }))}
            assignees={members
              .filter((member) => !member.deactivatedAt)
              .map((member) => ({ id: member.userId, name: member.name }))}
            statusOptions={SALE_STATUSES.map((value) => ({
              value,
              label: saleStatusLabel(value, t),
            }))}
          />
        </CardContent>
      </Card>

      {view === "board" ? (
        <BoardView
          organizationId={ctx.activeOrganization.id}
          canManage={ctx.permissions.includes("sale.manage")}
          filters={filters}
        />
      ) : (
        <ListView
          organizationId={ctx.activeOrganization.id}
          filters={filters}
          filterValues={filterValues}
          page={page}
          pageSize={pageSize}
          t={t}
        />
      )}
    </div>
  );
}

function filterQuery(filters: SalesFilterValues): Record<string, string> {
  const query: Record<string, string> = {};
  if (filters.q) query.q = filters.q;
  if (filters.status) query.status = filters.status;
  if (filters.projectId) query.projectId = filters.projectId;
  if (filters.currency) query.currency = filters.currency;
  if (filters.source) query.source = filters.source;
  if (filters.responsibleUserId) query.responsibleUserId = filters.responsibleUserId;
  if (filters.dateFrom) query.dateFrom = filters.dateFrom;
  if (filters.dateTo) query.dateTo = filters.dateTo;
  if (filters.amountFrom) query.amountFrom = filters.amountFrom;
  if (filters.amountTo) query.amountTo = filters.amountTo;
  return query;
}

function ViewSwitcher({
  view,
  filters,
  t,
}: {
  view: "list" | "board";
  filters: SalesFilterValues;
  t: TranslateFn;
}) {
  const query = filterQuery(filters);
  return (
    <div className="inline-flex overflow-hidden rounded-md border border-[var(--color-border)] text-sm">
      <Link
        href={{ pathname: "/prodaje", query }}
        className={`px-3 py-1.5 ${
          view === "list"
            ? "bg-[var(--color-brand-600)] text-white"
            : "bg-white text-[var(--color-foreground)] hover:bg-[var(--color-surface-inset)]"
        }`}
      >
        {t("common.list")}
      </Link>
      <Link
        href={{ pathname: "/prodaje", query: { ...query, view: "board" } }}
        className={`px-3 py-1.5 ${
          view === "board"
            ? "bg-[var(--color-brand-600)] text-white"
            : "bg-white text-[var(--color-foreground)] hover:bg-[var(--color-surface-inset)]"
        }`}
      >
        {t("common.board")}
      </Link>
    </div>
  );
}

async function BoardView({
  organizationId,
  canManage,
  filters,
}: {
  organizationId: string;
  canManage: boolean;
  filters: SalesListFilters;
}) {
  const board = await listSalesBoard({ organizationId, ...filters });
  const columns = board.map((col) => ({
    status: col.status,
    total: col.total,
    cards: col.cards.map((c) => ({
      ...c,
      createdAt: c.createdAt.toISOString(),
      contractDate: c.contractDate ? c.contractDate.toISOString() : null,
    })),
  }));
  return <SalesBoard columns={columns} canManage={canManage} />;
}

async function ListView({
  organizationId,
  filters,
  filterValues,
  page,
  pageSize,
  t,
}: {
  organizationId: string;
  filters: SalesListFilters;
  filterValues: SalesFilterValues;
  page: number;
  pageSize: number;
  t: TranslateFn;
}) {
  const { items, total } = await listSales({
    organizationId,
    page,
    pageSize,
    ...filters,
  });

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasFilters = Object.values(filterQuery(filterValues)).length > 0;

  return (
    <>
      {items.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-[var(--color-foreground-muted)]">
            {hasFilters ? t("deals.sales.filteredEmpty") : t("deals.sales.empty")}
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] md:block">
            <table className="min-w-full divide-y divide-[var(--color-border)] text-sm">
              <thead className="bg-[var(--color-surface-inset)] text-left text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
                <tr>
                  <th className="px-4 py-3">{t("deals.unit")}</th>
                  <th className="px-4 py-3">{t("units.columns.project")}</th>
                  <th className="px-4 py-3">{t("deals.buyer")}</th>
                  <th className="px-4 py-3">{t("common.statusLabel")}</th>
                  <th className="px-4 py-3 text-right">{t("common.amount")}</th>
                  <th className="px-4 py-3 text-right">{t("deals.created")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {items.map((s) => (
                  <tr key={s.id} className="hover:bg-[var(--color-surface-inset)]">
                    <td className="px-4 py-3">
                      <Link
                        href={`/prodaje/${s.id}`}
                        className="font-medium text-[var(--color-brand-700)] hover:underline"
                      >
                        {s.unit.code}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{s.project.name}</td>
                    <td className="px-4 py-3">
                      {s.buyer.firstName} {s.buyer.lastName}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_TONE[s.status]}`}
                      >
                        {saleStatusLabel(s.status, t)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-medium">
                      {formatMoney(s.finalPrice.toString(), s.currency as SupportedCurrency)}
                    </td>
                    <td className="px-4 py-3 text-right text-[var(--color-foreground-muted)]">
                      {formatDate(s.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid gap-3 md:hidden">
            {items.map((s) => (
              <Card key={s.id}>
                <CardContent className="space-y-2 py-3">
                  <div className="flex items-center justify-between">
                    <Link
                      href={`/prodaje/${s.id}`}
                      className="font-semibold text-[var(--color-brand-700)]"
                    >
                      {s.unit.code}
                    </Link>
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_TONE[s.status]}`}
                    >
                      {saleStatusLabel(s.status, t)}
                    </span>
                  </div>
                  <div className="text-xs text-[var(--color-foreground-muted)]">
                    {s.project.name} · {s.buyer.firstName} {s.buyer.lastName}
                  </div>
                  <div className="text-sm font-medium">
                    {formatMoney(s.finalPrice.toString(), s.currency as SupportedCurrency)}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {totalPages > 1 ? (
            <div className="flex items-center justify-between text-sm">
              <span className="text-[var(--color-foreground-muted)]">
                {t("deals.pageOf", { page, total: totalPages })}
              </span>
              <div className="flex gap-2">
                {page > 1 ? (
                  <Button asChild variant="outline" size="sm">
                    <Link
                      href={{
                        pathname: "/prodaje",
                        query: {
                          ...filterQuery(filterValues),
                          page: String(page - 1),
                        },
                      }}
                    >
                      {t("common.previous")}
                    </Link>
                  </Button>
                ) : null}
                {page < totalPages ? (
                  <Button asChild variant="outline" size="sm">
                    <Link
                      href={{
                        pathname: "/prodaje",
                        query: {
                          ...filterQuery(filterValues),
                          page: String(page + 1),
                        },
                      }}
                    >
                      {t("common.next")}
                    </Link>
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}
        </>
      )}
    </>
  );
}
