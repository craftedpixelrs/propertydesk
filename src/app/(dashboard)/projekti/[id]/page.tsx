import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PermissionGuard } from "@/components/app/permission-guard";
import { loadUserContext } from "@/server/auth/context";
import { getProjectById } from "@/server/services/projects.service";
import { listDocuments } from "@/server/services/documents.service";
import {
  listProjectSteps,
  loadProjectProcessSummary,
} from "@/server/services/projects/process.service";
import { prisma } from "@/server/db/prisma";
import { isDomainError } from "@/lib/errors";
import { formatDate } from "@/lib/formatters";
import { createT, projectStatusLabel } from "@/lib/i18n";
import { StructureManager } from "@/features/projects/structure-manager";
import { PhotoGallery, type PhotoItem } from "@/features/documents/photo-gallery";
import { ProjectMap } from "@/features/projects/project-map-loader";
import { CloneProjectDialog } from "@/features/projects/clone-project-dialog";
import { EditProjectDrawer } from "@/features/projects/edit-project-drawer";
import { RequestHandoverDialog } from "@/features/manager/request-handover-dialog";
import {
  ProjectProcessView,
  type PhaseViewModel,
  type ProcessViewModel,
  type StepViewModel,
  type StepItemViewModel,
} from "@/features/projects/process/project-process-view";
import { stepLabel as resolveStepLabel } from "@/features/projects/process/labels";
import { ProjectCostsView } from "@/features/projects/costs/project-costs-view";
import { listProjectParties } from "@/server/services/projects/parties.service";
import { ProjectLandView } from "@/features/projects/land/project-land-view";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function ProjectDetail({ params }: Props) {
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

  const canManageDocs = ctx.permissions.includes("document.manage");
  const photosResult = await listDocuments({
    organizationId: ctx.activeOrganization.id,
    entityType: "Project",
    entityId: project.id,
    imagesOnly: true,
    page: 1,
    pageSize: 60,
  });
  const photos: PhotoItem[] = photosResult.items.map((d) => ({
    id: d.id,
    fileName: d.fileName,
    originalFileName: d.originalFileName,
    mimeType: d.mimeType,
    size: d.size,
    isCover: d.isCover,
    sortOrder: d.sortOrder,
    createdAt: d.createdAt.toISOString(),
  }));

  const canManageProcess = ctx.permissions.includes("project.process");
  const canSubmitPhase = ctx.permissions.includes("project.phase_submit");
  const canApprovePhase = ctx.permissions.includes("project.phase_approve");
  const canReadCosts = ctx.permissions.includes("project.costs");
  const canManageCosts = ctx.permissions.includes("project.costs");
  const processResult = await listProjectSteps({
    organizationId: ctx.activeOrganization.id,
    projectId: project.id,
  });
  const processSummary = await loadProjectProcessSummary({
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
  const costParties = canReadCosts
    ? await listProjectParties({ organizationId: ctx.activeOrganization.id })
    : [];
  const projectUnitOptions = canReadCosts
    ? (
        await prisma.unit.findMany({
          where: { organizationId: ctx.activeOrganization.id, projectId: project.id },
          select: {
            id: true,
            code: true,
            building: { select: { name: true } },
          },
          orderBy: [{ code: "asc" }],
        })
      ).map((u) => ({
        id: u.id,
        label: u.building ? `${u.code} · ${u.building.name}` : u.code,
      }))
    : [];
  const costStepOptions = processResult.steps.flatMap((step) => {
    const topLabel = resolveStepLabel(step, t);
    const self = { id: step.id, label: topLabel };
    const children = step.children.map((child) => ({
      id: child.id,
      label: `${topLabel} · ${resolveStepLabel(child, t)}`,
    }));
    return [self, ...children];
  });
  const currentStepLabel = processSummary.currentStepKey
    ? resolveStepLabel(
        { templateKey: processSummary.currentStepKey, name: processSummary.currentStepName ?? "" },
        t,
      )
    : processSummary.currentStepName;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-mono text-xs text-[var(--color-foreground-muted)] uppercase">
            {project.code}
          </div>
          <h1 className="text-2xl font-semibold">{project.name}</h1>
          <div className="text-sm text-[var(--color-foreground-muted)]">
            {project.city ?? "-"}
            {project.address ? ` · ${project.address}` : ""}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <PermissionGuard permission="project.update">
            <EditProjectDrawer
              projectId={project.id}
              projectCode={project.code}
              initialValues={{
                code: project.code,
                name: project.name,
                city: project.city ?? "",
                address: project.address ?? "",
                municipality: project.municipality ?? "",
                postalCode: project.postalCode ?? "",
                latitude: project.latitude ? String(project.latitude) : "",
                longitude: project.longitude ? String(project.longitude) : "",
                coverImageUrl: project.coverImageUrl ?? "",
                projectStatus: project.projectStatus ?? "",
                salesStartDate: project.salesStartDate
                  ? project.salesStartDate.toISOString().slice(0, 10)
                  : "",
                constructionStartDate: project.constructionStartDate
                  ? project.constructionStartDate.toISOString().slice(0, 10)
                  : "",
                expectedCompletionDate: project.expectedCompletionDate
                  ? project.expectedCompletionDate.toISOString().slice(0, 10)
                  : "",
                defaultCurrency: project.defaultCurrency ?? "",
                defaultVatRate: project.defaultVatRate ? String(project.defaultVatRate) : "",
                description: project.description ?? "",
                internalNotes: project.internalNotes ?? "",
                landCost: project.landCost ? String(project.landCost) : "",
                constructionCost: project.constructionCost ? String(project.constructionCost) : "",
                marketingCost: project.marketingCost ? String(project.marketingCost) : "",
                otherCost: project.otherCost ? String(project.otherCost) : "",
                budgetNote: project.budgetNote ?? "",
                publicMicrositeEnabled: project.publicMicrositeEnabled ? "true" : "false",
                publicMicrositeSlug: project.publicMicrositeSlug ?? "",
                networkCatalogEnabled: project.networkCatalogEnabled ? "true" : "false",
              }}
            >
              <Button variant="outline">{t("inventory.projects.edit")}</Button>
            </EditProjectDrawer>
          </PermissionGuard>
          <PermissionGuard permission="inventory.import">
            <Button asChild variant="outline">
              <Link href={`/projekti/${project.id}/uvoz`}>{t("import.title")}</Link>
            </Button>
          </PermissionGuard>
          <PermissionGuard permission="project.create">
            <CloneProjectDialog
              projectId={project.id}
              sourceCode={project.code}
              sourceName={project.name}
            />
          </PermissionGuard>
          <PermissionGuard permission="inventory.manage">
            <Button asChild>
              <Link href={`/projekti/${project.id}/jedinice/nova`}>{t("units.newUnit")}</Link>
            </Button>
          </PermissionGuard>
          <PermissionGuard permission="project.handover_manager">
            <RequestHandoverDialog projectId={project.id} />
          </PermissionGuard>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label={t("projects.summary.totalUnits")} value={project._count.units} />
        <StatCard label={t("nav.reservations")} value={project._count.reservations} />
        <StatCard label={t("nav.sales")} value={project._count.sales} />
        <StatCard
          label={t("common.statusLabel")}
          value={projectStatusLabel(project.projectStatus, t)}
        />
      </div>

      {processSummary.started ? (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div className="flex flex-wrap items-center gap-6">
              <div>
                <div className="text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
                  {t("process.title")}
                </div>
                <div className="mt-0.5 font-medium">
                  {t("process.progress", {
                    done: processSummary.completedSteps,
                    total: processSummary.totalSteps,
                    percent: Math.round(processSummary.progress * 100),
                  })}
                </div>
              </div>
              {currentStepLabel ? (
                <div>
                  <div className="text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
                    {t("process.currentStepLabel")}
                  </div>
                  <div className="mt-0.5 font-medium">{currentStepLabel}</div>
                </div>
              ) : null}
              {processSummary.overdueCount > 0 ? (
                <div>
                  <div className="text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
                    {t("process.overdueLabel")}
                  </div>
                  <div className="mt-0.5 font-medium text-red-700">
                    {processSummary.overdueCount}
                  </div>
                </div>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{t("projects.tabs.overview")}</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <InfoRow label={t("projects.fields.name")} value={project.name} />
          <InfoRow label={t("inventory.columns.code")} value={project.code} />
          <InfoRow label={t("projects.fields.city")} value={project.city ?? "-"} />
          <InfoRow label={t("projects.fields.municipality")} value={project.municipality ?? "-"} />
          <InfoRow label={t("projects.fields.address")} value={project.address ?? "-"} />
          <InfoRow label={t("projects.fields.postalCode")} value={project.postalCode ?? "-"} />
          <InfoRow label={t("projects.fields.defaultCurrency")} value={project.defaultCurrency} />
          <InfoRow
            label={t("inventory.projects.vatRate")}
            value={project.defaultVatRate ? `${project.defaultVatRate.toString()}%` : "-"}
          />
          <InfoRow label={t("inventory.columns.created")} value={formatDate(project.createdAt)} />
          <InfoRow
            label={t("inventory.projects.expectedCompletion")}
            value={
              project.expectedCompletionDate ? formatDate(project.expectedCompletionDate) : "-"
            }
          />
          {project.description ? (
            <div className="sm:col-span-2">
              <div className="text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
                {t("projects.fields.description")}
              </div>
              <div className="mt-1 text-sm whitespace-pre-wrap">{project.description}</div>
            </div>
          ) : null}
          {project.publicMicrositeEnabled ? (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm sm:col-span-2">
              <div className="font-medium text-emerald-800">
                {t("inventory.projects.micrositeActive")}
              </div>
              <div className="mt-1 text-emerald-700">
                <a
                  href={`/p/projekat/${project.publicMicrositeSlug ?? project.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  /p/projekat/{project.publicMicrositeSlug ?? project.slug}
                </a>
              </div>
            </div>
          ) : null}
          {project.networkCatalogEnabled ? (
            <div className="rounded-md border border-sky-200 bg-sky-50 p-3 text-sm sm:col-span-2">
              <div className="font-medium text-sky-900">
                {t("inventory.projects.networkCatalogActive")}
              </div>
              <div className="mt-1 text-sky-800">
                {t("inventory.projects.networkCatalogActiveHint")}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <PhotoGallery
        entityType="Project"
        entityId={project.id}
        photos={photos}
        canManage={canManageDocs}
        uploadCategory="PROJECT"
      />

      <Card>
        <CardHeader>
          <CardTitle>{t("inventory.projects.location")}</CardTitle>
        </CardHeader>
        <CardContent>
          {project.latitude != null && project.longitude != null ? (
            <ProjectMap latitude={Number(project.latitude)} longitude={Number(project.longitude)} />
          ) : (
            <div className="rounded-md border border-dashed border-[var(--color-border)] px-4 py-6 text-center text-sm text-[var(--color-foreground-muted)]">
              {t("inventory.projects.noCoordinates")}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>{t("structure.title")}</CardTitle>
              <p className="text-xs text-[var(--color-foreground-muted)]">
                {t("inventory.structure.help")}
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <StructureManager
            projectId={project.id}
            buildings={project.buildings.map((b) => ({
              id: b.id,
              code: b.code,
              name: b.name,
              entrances: b.entrances.map((e) => ({
                id: e.id,
                code: e.code,
                name: e.name,
                floors: e.floors.map((f) => ({ id: f.id, label: f.label })),
              })),
            }))}
            canManage={ctx.permissions.includes("inventory.manage")}
          />
        </CardContent>
      </Card>

      <ProjectProcessView
        projectId={project.id}
        canManage={canManageProcess}
        canSubmitPhase={canSubmitPhase}
        canApprovePhase={canApprovePhase}
        initial={processViewModel}
        members={memberOptions}
        buildings={buildingOptions}
        currentUserId={ctx.user.id}
        fullView={false}
      />

      {canReadCosts ? (
        <ProjectCostsView
          projectId={project.id}
          canManage={canManageCosts}
          defaultCurrency={project.defaultCurrency}
          steps={costStepOptions}
          parties={costParties}
        />
      ) : null}

      {canReadCosts ? (
        <ProjectLandView
          projectId={project.id}
          canManage={canManageCosts}
          defaultCurrency={project.defaultCurrency}
          parties={costParties}
          units={projectUnitOptions}
        />
      ) : null}

      <div className="flex items-center gap-2">
        <Button asChild variant="outline">
          <Link href={`/jedinice?projectId=${project.id}`}>
            {t("inventory.projects.viewAllUnits")}
          </Link>
        </Button>
      </div>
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

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
        {label}
      </div>
      <div className="mt-0.5">{value}</div>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: number | string }) {
  return (
    <Card>
      <CardContent className="py-3">
        <div className="text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
          {label}
        </div>
        <div className="text-2xl font-semibold tabular-nums">{value}</div>
      </CardContent>
    </Card>
  );
}
