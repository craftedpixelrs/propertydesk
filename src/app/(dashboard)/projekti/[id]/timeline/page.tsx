import { notFound } from "next/navigation";

import { requirePermission } from "@/server/permissions/require";
import { prisma } from "@/server/db/prisma";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/formatters/date";
import { listProjectDependencies } from "@/server/services/projects/dependencies.service";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function ProjectTimelinePage({ params }: PageProps) {
  const ctx = await requirePermission("project.read");
  const { id: projectId } = await params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, organizationId: ctx.organization.organizationId },
    select: {
      id: true,
      name: true,
      salesStartDate: true,
      constructionStartDate: true,
      expectedCompletionDate: true,
    },
  });
  if (!project) notFound();

  const [steps, deps] = await Promise.all([
    prisma.projectStep.findMany({
      where: {
        organizationId: ctx.organization.organizationId,
        projectId,
        parentId: null,
      },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        name: true,
        templateKey: true,
        phaseKey: true,
        status: true,
        startedAt: true,
        completedAt: true,
        dueDate: true,
      },
    }),
    listProjectDependencies({
      organizationId: ctx.organization.organizationId,
      projectId,
    }),
  ]);

  // Minimalna timeline — tablični prikaz; Gantt vizualizacija dolazi u
  // Faza 10 (UI reorg) uz namensku klijentsku komponentu.
  const anchorStart =
    project.constructionStartDate ??
    project.salesStartDate ??
    steps.find((s) => s.startedAt)?.startedAt ??
    new Date();
  const anchorEnd =
    project.expectedCompletionDate ??
    steps.find((s) => s.completedAt)?.completedAt ??
    new Date(anchorStart.getTime() + 1000 * 60 * 60 * 24 * 365);

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Timeline — {project.name}</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Hronološki pregled koraka i planiranih rokova. Opseg:{" "}
          {formatDate(anchorStart)} — {formatDate(anchorEnd)}. Grafička Gantt
          vizualizacija sa zavisnostima dolazi u Fazi 10.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Koraci po redu šablona ({steps.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {steps.length === 0 ? (
            <div className="text-sm text-neutral-500">
              Projekat nema pokrenut tok. Otvorite karticu „Tok projekta“ da
              pokrenete korake.
            </div>
          ) : (
            <ul className="divide-y divide-[var(--color-border)] text-sm">
              {steps.map((s) => (
                <li
                  key={s.id}
                  className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="font-medium">{s.name}</div>
                    <div className="text-xs text-neutral-500">
                      {s.phaseKey ?? "—"} · {s.templateKey ?? "sopstveno"}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-500">
                    <span>status: {s.status}</span>
                    {s.startedAt ? <span>start: {formatDate(s.startedAt)}</span> : null}
                    {s.completedAt ? (
                      <span>kraj: {formatDate(s.completedAt)}</span>
                    ) : null}
                    {s.dueDate ? <span>rok: {formatDate(s.dueDate)}</span> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Zavisnosti ({deps.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {deps.length === 0 ? (
            <div className="text-sm text-neutral-500">
              Nema definisanih zavisnosti između koraka.
            </div>
          ) : (
            <ul className="divide-y divide-[var(--color-border)] text-sm">
              {deps.map((d) => (
                <li key={d.id} className="flex items-center justify-between py-2">
                  <div>
                    <span className="font-medium">{d.predecessorStep.name}</span>{" "}
                    <span className="text-neutral-500">→</span>{" "}
                    <span className="font-medium">{d.successorStep.name}</span>
                  </div>
                  <div className="text-xs text-neutral-500">
                    {d.kind}
                    {d.lagDays !== 0 ? ` (+${d.lagDays}d)` : null}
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
