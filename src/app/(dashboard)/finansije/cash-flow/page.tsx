import { requirePermission } from "@/server/permissions/require";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { summarizeCashflow } from "@/server/services/finance/cashflow.service";

export default async function CashflowPage() {
  const ctx = await requirePermission("project.costs");
  const summaries = await summarizeCashflow({
    organizationId: ctx.organization.organizationId,
  });

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Cash flow</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Finansijski pregled priliva i odliva po valuti. Finance modul
          <strong> nije fiskalni računovodstveni sistem</strong> — vrednosti
          su interne i služe za planiranje i praćenje.
        </p>
      </div>

      {summaries.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-neutral-500">
            Nema zapisa u cash flow tabeli. Posle prvih uplata / troškova
            ovde će se pojaviti sažetak po valuti.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {summaries.map((s) => (
            <Card key={s.currency}>
              <CardHeader>
                <CardTitle className="text-base">Valuta: {s.currency}</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-y-1 text-sm">
                <Row label="Plan priliva" value={s.planInflow} />
                <Row label="Plan odliva" value={s.planOutflow} />
                <Row label="Stvarni priliv" value={s.actualInflow} />
                <Row label="Stvarni odliv" value={s.actualOutflow} />
                <div className="mt-2 flex items-center justify-between border-t border-[var(--color-border)] pt-2 font-medium">
                  <span>Neto</span>
                  <span>
                    {s.net} {s.currency}
                  </span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-neutral-500">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
