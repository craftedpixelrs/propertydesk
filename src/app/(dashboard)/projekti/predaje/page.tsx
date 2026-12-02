import Link from "next/link";
import type { BuildingHandoverStatus } from "@prisma/client";

import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { loadUserContext, requireTenantPage } from "@/server/auth/context";
import { listSourceHandovers } from "@/server/services/manager/handover.service";
import { formatDate } from "@/lib/formatters";
import { createT } from "@/lib/i18n";

export const dynamic = "force-dynamic";

const STATUS_TONE: Record<BuildingHandoverStatus, string> = {
  PENDING: "bg-amber-100 text-amber-700",
  ACCEPTED: "bg-emerald-100 text-emerald-700",
  REJECTED: "bg-rose-100 text-rose-700",
  CANCELED: "bg-neutral-200 text-neutral-700",
};

export default async function InvestorHandoversPage() {
  const ctx = await loadUserContext();
  requireTenantPage(ctx, { permission: "project.handover_manager", orgType: "INVESTOR" });
  const t = createT(ctx.user.locale);

  const rows = await listSourceHandovers({ sourceOrganizationId: ctx.activeOrganization.id });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("nav.handovers")}</h1>
        <p className="text-sm text-[var(--color-foreground-muted)]">
          {t("manager.handover.investorSubtitle")}
        </p>
      </div>

      {rows.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-10 text-center text-sm text-[var(--color-foreground-muted)]">
            <p className="max-w-md">{t("manager.handover.emptyInvestor")}</p>
            <Button asChild variant="outline" size="sm">
              <Link href="/projekti">{t("manager.handover.openProjects")}</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-md border border-[var(--color-border)] bg-[var(--color-surface)]">
          <table className="min-w-full divide-y divide-[var(--color-border)] text-sm">
            <thead className="bg-[var(--color-surface-inset)] text-left text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
              <tr>
                <th className="px-4 py-3">{t("manager.handover.summary.projectName")}</th>
                <th className="px-4 py-3">Upravnik</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Pokrenuto</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-[var(--color-surface-inset)]">
                  <td className="px-4 py-3">
                    <div className="font-medium">{r.sourceProject.name}</div>
                    <div className="font-mono text-xs text-[var(--color-foreground-muted)]">
                      {r.sourceProject.code}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {r.targetOrganization?.name ?? r.targetContactName ?? r.targetContactEmail}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_TONE[r.status]}`}
                    >
                      {t(`manager.handover.status.${r.status}` as const)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-[var(--color-foreground-muted)]">
                    {formatDate(r.initiatedAt)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/projekti/${r.sourceProject.id}`}>{t("common.open")}</Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
