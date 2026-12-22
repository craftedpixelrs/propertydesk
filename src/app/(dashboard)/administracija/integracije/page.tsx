import { requireSuperAdmin } from "@/server/permissions/require";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { prisma } from "@/server/db/prisma";
import { CONTRACT_CATALOG } from "@/server/services/integrations/contracts";
import { listRegisteredContracts } from "@/server/services/integrations/handler-registry";

export default async function PlatformIntegrationsPage() {
  await requireSuperAdmin();

  const [grouped, registered] = await Promise.all([
    prisma.moduleOutboxEvent.groupBy({
      by: ["contract", "status"],
      _count: { id: true },
      orderBy: [{ contract: "asc" }],
    }),
    Promise.resolve(listRegisteredContracts()),
  ]);

  const byContract = new Map<
    string,
    { PENDING: number; DELIVERED: number; FAILED: number; SKIPPED: number }
  >();
  for (const row of grouped) {
    const entry = byContract.get(row.contract) ?? {
      PENDING: 0,
      DELIVERED: 0,
      FAILED: 0,
      SKIPPED: 0,
    };
    entry[row.status] = row._count.id;
    byContract.set(row.contract, entry);
  }

  const registeredSet = new Set(registered);

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Integracije između modula</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Outbox prati sve događaje koje jedan modul objavljuje drugom. Nedostajući handler → status
          SKIPPED; biva PENDING ponovo posle reaktivacije target modula.
        </p>
      </div>

      {CONTRACT_CATALOG.map((contract) => {
        const stats = byContract.get(contract.id) ?? {
          PENDING: 0,
          DELIVERED: 0,
          FAILED: 0,
          SKIPPED: 0,
        };
        const hasHandler = registeredSet.has(contract.id);
        return (
          <Card key={contract.id}>
            <CardHeader className="flex flex-row items-start justify-between gap-2">
              <div>
                <CardTitle className="text-base">
                  <span className="font-mono text-xs">{contract.id}</span>
                </CardTitle>
                <div className="mt-1 text-xs text-neutral-500">
                  {contract.from} → {contract.to}
                </div>
                <div className="mt-1 text-sm">{contract.description}</div>
              </div>
              <Badge tone={hasHandler ? "success" : "warning"}>
                {hasHandler ? "handler registrovan" : "handler nedostaje"}
              </Badge>
            </CardHeader>
            <CardContent className="grid grid-cols-4 gap-2 text-xs">
              <Stat label="PENDING" value={stats.PENDING} tone="info" />
              <Stat label="DELIVERED" value={stats.DELIVERED} tone="success" />
              <Stat label="SKIPPED" value={stats.SKIPPED} tone="neutral" />
              <Stat label="FAILED" value={stats.FAILED} tone="danger" />
            </CardContent>
          </Card>
        );
      })}

      <div className="text-xs text-neutral-500">
        Ručni replay FAILED događaja i detaljan tab po organizaciji dolazi u sledećem iteraciji
        (link sa /administracija/organizacije/[id]).
      </div>
    </section>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "info" | "success" | "neutral" | "danger";
}) {
  return (
    <div className="flex items-center justify-between rounded border border-[var(--color-border)] px-2 py-1">
      <Badge tone={tone} className="text-[10px]">
        {label}
      </Badge>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
