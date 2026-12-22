import { requireSuperAdmin } from "@/server/permissions/require";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getModules } from "@/modules/registry";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function OrgIntegrationsTab({ params: _params }: PageProps) {
  await requireSuperAdmin();

  const contracts = getModules().flatMap((m) =>
    (m.contracts ?? []).map((c) => ({ module: m.id, ...c })),
  );

  return (
    <section className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Planirani ugovori između modula (Faza 8)</CardTitle>
        </CardHeader>
        <CardContent>
          {contracts.length === 0 ? (
            <div className="text-sm text-neutral-500">
              Nema deklarisanih integracija u manifestima.
            </div>
          ) : (
            <ul className="divide-y divide-[var(--color-border)] text-sm">
              {contracts.map((c) => (
                <li
                  key={`${c.module}:${c.contract}`}
                  className="flex items-center justify-between py-2"
                >
                  <div>
                    <span className="font-mono">{c.contract}</span>
                    <div className="text-xs text-neutral-500">
                      {c.from} → {c.to} {c.required ? "(obavezno)" : "(opciono)"}
                    </div>
                  </div>
                  <span className="text-xs text-neutral-500">plan: Faza 8</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <div className="text-xs text-neutral-500">
        Faza 8 materijalizuje outbox tabelu, reconcile posao i per-org toggle integracija.
      </div>
    </section>
  );
}
