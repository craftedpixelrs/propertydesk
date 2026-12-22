import { notFound } from "next/navigation";

import { requirePermission } from "@/server/permissions/require";
import { prisma } from "@/server/db/prisma";
import { listProjectDefects } from "@/server/services/projects/defects.service";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/formatters/date";

interface PageProps {
  params: Promise<{ id: string }>;
}

const SEVERITY_TONE: Record<string, "neutral" | "info" | "warning" | "danger"> = {
  LOW: "neutral",
  MEDIUM: "info",
  HIGH: "warning",
  CRITICAL: "danger",
};

const STATUS_TONE: Record<string, "neutral" | "info" | "success" | "warning" | "danger"> = {
  OPEN: "danger",
  IN_PROGRESS: "warning",
  RESOLVED: "success",
  REJECTED: "neutral",
  CLOSED: "neutral",
};

export default async function ProjectDefectsPage({ params }: PageProps) {
  const ctx = await requirePermission("project.read");
  const { id: projectId } = await params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, organizationId: ctx.organization.organizationId },
    select: { id: true, name: true },
  });
  if (!project) notFound();

  const defects = await listProjectDefects({
    organizationId: ctx.organization.organizationId,
    projectId,
  });

  const grouped = {
    OPEN: defects.filter((d) => d.status === "OPEN"),
    IN_PROGRESS: defects.filter((d) => d.status === "IN_PROGRESS"),
    RESOLVED: defects.filter((d) => d.status === "RESOLVED"),
    REJECTED: defects.filter((d) => d.status === "REJECTED"),
    CLOSED: defects.filter((d) => d.status === "CLOSED"),
  };

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Nedostaci (punch list)</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Zabeleženi nedostaci po projektu {project.name}. Severity utiče na
          sortiranje; kritični se vide prvi. Zatvoreni ostaju u evidenciji.
        </p>
      </div>

      {Object.entries(grouped).map(([status, rows]) => (
        <Card key={status}>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">
              <Badge tone={STATUS_TONE[status] ?? "neutral"}>{status}</Badge>{" "}
              <span className="ml-2 text-sm font-normal text-neutral-500">
                {rows.length}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {rows.length === 0 ? (
              <div className="text-xs text-neutral-500">—</div>
            ) : (
              <ul className="divide-y divide-[var(--color-border)]">
                {rows.map((d) => (
                  <li key={d.id} className="py-2 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-medium">{d.title}</div>
                        {d.description ? (
                          <div className="text-xs text-neutral-500">{d.description}</div>
                        ) : null}
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                          {d.unit ? <span>Jed: {d.unit.code}</span> : null}
                          {d.building ? <span>Zgrada: {d.building.code}</span> : null}
                          {d.step ? <span>Korak: {d.step.name}</span> : null}
                          {d.dueDate ? <span>Rok: {formatDate(d.dueDate)}</span> : null}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <Badge tone={SEVERITY_TONE[d.severity] ?? "neutral"}>
                          {d.severity}
                        </Badge>
                        <div className="text-xs text-neutral-500">
                          {d.assignedToUser?.name ??
                            d.assignedToParty?.name ??
                            "neraspoređen"}
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ))}
    </section>
  );
}
