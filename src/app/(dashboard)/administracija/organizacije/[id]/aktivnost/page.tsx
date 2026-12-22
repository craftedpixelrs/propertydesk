import { notFound } from "next/navigation";

import { prisma } from "@/server/db/prisma";
import { requireSuperAdmin } from "@/server/permissions/require";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/formatters/date";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string; action?: string }>;
}

const PAGE_SIZE = 50;

export default async function OrgActivityTab({ params, searchParams }: PageProps) {
  await requireSuperAdmin();
  const { id: organizationId } = await params;
  const sp = await searchParams;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { id: true, name: true },
  });
  if (!org) notFound();

  const [logs, total, moduleEvents] = await Promise.all([
    prisma.auditLog.findMany({
      where: {
        organizationId,
        ...(sp.action ? { action: sp.action } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        createdAt: true,
        actor: { select: { name: true, email: true } },
      },
    }),
    prisma.auditLog.count({
      where: {
        organizationId,
        ...(sp.action ? { action: sp.action } : {}),
      },
    }),
    prisma.organizationModuleEvent.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);

  return (
    <section className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Nedavni događaji modula</CardTitle>
        </CardHeader>
        <CardContent>
          {moduleEvents.length === 0 ? (
            <div className="text-sm text-neutral-500">Nema događaja.</div>
          ) : (
            <ul className="divide-y divide-[var(--color-border)]">
              {moduleEvents.map((e) => (
                <li
                  key={e.id}
                  className="flex flex-col gap-1 py-2 text-sm sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-2">
                    <Badge tone="info">{e.kind}</Badge>
                    <span className="font-mono text-xs">{e.moduleId}</span>
                    {e.previousState ? (
                      <span className="text-xs text-neutral-500">
                        {e.previousState} → {e.newState ?? "—"}
                      </span>
                    ) : (
                      <span className="text-xs text-neutral-500">→ {e.newState ?? "—"}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-neutral-500">
                    {e.reason ? <span>{e.reason}</span> : null}
                    <span>{formatDateTime(e.createdAt)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Audit log organizacije ({total})</CardTitle>
        </CardHeader>
        <CardContent>
          {logs.length === 0 ? (
            <div className="text-sm text-neutral-500">
              Nema zabeleženih događaja za ovaj filter.
            </div>
          ) : (
            <ul className="divide-y divide-[var(--color-border)]">
              {logs.map((log) => (
                <li
                  key={log.id}
                  className="flex flex-col gap-1 py-2 text-sm sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-2">
                    <Badge tone="neutral">{log.action}</Badge>
                    <span className="text-xs text-neutral-500">
                      {log.entityType}
                      {log.entityId ? ` · ${log.entityId}` : ""}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-neutral-500">
                    {log.actor?.name ?? log.actor?.email ?? "sistem"}
                    <span>·</span>
                    <span>{formatDateTime(log.createdAt)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
