import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { Button } from "@/components/ui/button";
import { loadUserContext } from "@/server/auth/context";
import { getProjectById } from "@/server/services/projects.service";
import { listProjectSteps } from "@/server/services/projects/process.service";
import { prisma } from "@/server/db/prisma";
import { isDomainError } from "@/lib/errors";
import { createT } from "@/lib/i18n";
import {
  ProjectProcessView,
  type PhaseViewModel,
  type ProcessViewModel,
  type StepViewModel,
  type StepItemViewModel,
} from "@/features/projects/process/project-process-view";

interface Props {
  params: Promise<{ id: string }>;
}

/**
 * „Tok projekta“ — pun ekran sa trakom pet faza, listom koraka
 * filtriranom po izabranoj fazi i akcijama za slanje / potvrdu /
 * vraćanje faze. Vidljiv je svakoj ulozi koja ima `project.read`
 * (uključujući nove investor role Rukovodilac i Saradnik), a akcije
 * se otkrivaju samo kad korisnik ima odgovarajuću dozvolu
 * (`project.phase_submit` / `project.phase_approve`).
 */
export default async function ProjectFlowPage({ params }: Props) {
  const { id } = await params;
  const ctx = await loadUserContext();
  if (!ctx) redirect("/sign-in");
  if (!ctx.activeOrganization) redirect("/podesavanja");
  const t = createT(ctx.user.locale);

  let project: Awaited<ReturnType<typeof getProjectById>>;
  try {
    project = await getProjectById(ctx.activeOrganization.id, id);
  } catch (err) {
    if (isDomainError(err) && err.code === "NOT_FOUND") return notFound();
    throw err;
  }

  const canManageProcess = ctx.permissions.includes("project.process");
  const canSubmitPhase = ctx.permissions.includes("project.phase_submit");
  const canApprovePhase = ctx.permissions.includes("project.phase_approve");

  const processResult = await listProjectSteps({
    organizationId: ctx.activeOrganization.id,
    projectId: project.id,
  });

  const members = await prisma.member.findMany({
    where: { organizationId: ctx.activeOrganization.id },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
  const memberOptions = members
    .map((m) => ({ id: m.user.id, name: m.user.name || m.user.email }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const buildingOptions = project.buildings.map((b) => ({
    id: b.id,
    label: `${b.code} · ${b.name}`,
  }));

  const processViewModel: ProcessViewModel = {
    started: processResult.started,
    progress: processResult.progress,
    totalSteps: processResult.totalSteps,
    completedSteps: processResult.completedSteps,
    currentPhaseKey: processResult.currentPhaseKey,
    steps: processResult.steps.map(toStepViewModel),
    phases: processResult.phases.map(
      (p): PhaseViewModel => ({
        key: p.key,
        order: p.order,
        state: p.state,
        locked: p.locked,
        submittedAt: p.submittedAt ? p.submittedAt.toISOString() : null,
        submittedByUserName: p.submittedByUserName,
        decidedAt: p.decidedAt ? p.decidedAt.toISOString() : null,
        decidedByUserName: p.decidedByUserName,
        returnReason: p.returnReason,
        totalSteps: p.totalSteps,
        completedSteps: p.completedSteps,
        activeSteps: p.activeSteps,
        version: p.version,
      }),
    ),
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-mono text-xs text-[var(--color-foreground-muted)] uppercase">
            {project.code}
          </div>
          <h1 className="text-2xl font-semibold">
            {t("process.title")} · {project.name}
          </h1>
          <p className="text-sm text-[var(--color-foreground-muted)]">
            {t("process.phases.heading")}
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/projekti/${project.id}`}>{t("process.stepBackToList")}</Link>
        </Button>
      </div>

      <ProjectProcessView
        projectId={project.id}
        canManage={canManageProcess}
        canSubmitPhase={canSubmitPhase}
        canApprovePhase={canApprovePhase}
        initial={processViewModel}
        members={memberOptions}
        buildings={buildingOptions}
        currentUserId={ctx.user.id}
        fullView
      />
    </div>
  );
}

function toStepViewModel(
  step: Awaited<ReturnType<typeof listProjectSteps>>["steps"][number],
): StepViewModel {
  return {
    id: step.id,
    templateKey: step.templateKey,
    phaseKey: step.phaseKey,
    name: step.name,
    description: step.description,
    sortOrder: step.sortOrder,
    status: step.status,
    effectiveStatus: step.effectiveStatus,
    dueDate: step.dueDate ? step.dueDate.toISOString().slice(0, 10) : null,
    startedAt: step.startedAt ? step.startedAt.toISOString() : null,
    completedAt: step.completedAt ? step.completedAt.toISOString() : null,
    assignedUserId: step.assignedUserId,
    assignedUserName: step.assignedUserName,
    buildingId: step.buildingId,
    buildingName: step.buildingName,
    decisionNumber: step.decisionNumber,
    decisionIssuer: step.decisionIssuer,
    decisionDate: step.decisionDate ? step.decisionDate.toISOString().slice(0, 10) : null,
    decisionValidUntil: step.decisionValidUntil
      ? step.decisionValidUntil.toISOString().slice(0, 10)
      : null,
    notes: step.notes,
    version: step.version,
    items: step.items.map((item): StepItemViewModel => ({
      id: item.id,
      label: item.label,
      templateKey: item.templateKey,
      sortOrder: item.sortOrder,
      notRequired: item.notRequired,
      notes: item.notes,
      documentCount: item.documentCount,
    })),
    itemsDone: step.itemsDone,
    children: step.children.map(toStepViewModel),
    hasChildren: step.hasChildren,
  };
}
