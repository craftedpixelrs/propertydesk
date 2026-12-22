import Link from "next/link";

import { requirePermission } from "@/server/permissions/require";
import { prisma } from "@/server/db/prisma";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default async function BudgetsIndexPage() {
  const ctx = await requirePermission("project.costs");

  const projects = await prisma.project.findMany({
    where: {
      organizationId: ctx.organization.organizationId,
      archivedAt: null,
    },
    select: {
      id: true,
      name: true,
      code: true,
      _count: { select: { budgets: true } },
    },
    orderBy: { name: "asc" },
  });

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Budžeti projekata</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Jedan projekat može imati više budžeta (original + rebalansi); aktivan
          je samo jedan. Stavke idu po fazi, kategoriji i troškovnom centru.
        </p>
      </div>

      {projects.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-neutral-500">
            Nema aktivnih projekata.
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-2">
          {projects.map((p) => (
            <li key={p.id}>
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle className="text-base">
                    <Link
                      href={`/projekti/${p.id}`}
                      className="hover:underline"
                    >
                      {p.code} · {p.name}
                    </Link>
                  </CardTitle>
                  <Badge tone={p._count.budgets > 0 ? "success" : "neutral"}>
                    {p._count.budgets} budžet(a)
                  </Badge>
                </CardHeader>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <div className="rounded-md border border-dashed border-[var(--color-border)] p-3 text-xs text-neutral-500">
        Dodavanje novog budžeta, aktivacija i stavke idu kroz Faza 10 UI
        reorganizaciju; servis za sada postoji u <code>budgets.service.ts</code>.
      </div>
    </section>
  );
}
