import { requirePermission } from "@/server/permissions/require";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { listLoans } from "@/server/services/finance/loans.service";
import { formatDate } from "@/lib/formatters/date";

const KIND_LABEL: Record<string, string> = {
  BANK_LOAN: "Bankarski kredit",
  MORTGAGE: "Hipoteka",
  PRIVATE_LOAN: "Privatni zajam",
  LEASING: "Lizing",
};

const STATUS_TONE: Record<string, "success" | "warning" | "danger" | "neutral"> = {
  ACTIVE: "success",
  PAID_OFF: "neutral",
  DEFAULTED: "danger",
  CANCELED: "neutral",
};

export default async function LoansPage() {
  const ctx = await requirePermission("project.costs");
  const loans = await listLoans({
    organizationId: ctx.organization.organizationId,
    includeClosed: true,
  });

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Krediti i hipoteke</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Finansijsko praćenje kredita i hipoteka: glavnica, kamata, uplate,
          rate. Finance modul nije fiskalni sistem.
        </p>
      </div>

      {loans.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-neutral-500">
            Nema evidentiranih kredita.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {loans.map((loan) => (
            <Card key={loan.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    {loan.reference} · {loan.lender}
                  </CardTitle>
                  <div className="mt-1 text-xs text-neutral-500">
                    {KIND_LABEL[loan.kind]} · od {formatDate(loan.startDate)}
                    {loan.endDate ? ` do ${formatDate(loan.endDate)}` : ""}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Badge tone={STATUS_TONE[loan.status]}>{loan.status}</Badge>
                  <div className="text-xs text-neutral-500">
                    {loan._count.payments} uplata · {loan._count.obligations} rata
                  </div>
                </div>
              </CardHeader>
              <CardContent className="text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-neutral-500">Glavnica</span>
                  <span className="tabular-nums">
                    {loan.principalAmount.toString()} {loan.currency}
                  </span>
                </div>
                {loan.interestRate ? (
                  <div className="mt-1 flex items-center justify-between">
                    <span className="text-neutral-500">Kamatna stopa</span>
                    <span className="tabular-nums">
                      {loan.interestRate.toString()} %
                    </span>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
