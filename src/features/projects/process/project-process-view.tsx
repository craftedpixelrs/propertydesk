"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useT } from "@/components/app/i18n-provider";
import { apiClient, ApiClientError } from "@/lib/api-client";
import {
  PROJECT_PHASE_TEMPLATE,
  type ProjectPhaseKey,
  type ProjectPhaseState,
  type ProjectStepStatus,
} from "@/lib/projects/process-template";
import {
  stepLabel,
  itemLabel,
  stepDescription,
  phaseLabel,
} from "@/features/projects/process/labels";
import { StepAttachments } from "@/features/projects/process/step-attachments";
import { CommentThread } from "@/features/comments/comment-thread";
import { formatDate } from "@/lib/formatters";

const STEP_STATUSES: ProjectStepStatus[] = [
  "NOT_STARTED",
  "IN_PROGRESS",
  "COMPLETED",
  "NOT_APPLICABLE",
];

export interface MemberOption {
  id: string;
  name: string;
}

export interface BuildingOption {
  id: string;
  label: string;
}

export interface StepItemViewModel {
  id: string;
  label: string;
  templateKey: string | null;
  sortOrder: number;
  notRequired: boolean;
  notes: string | null;
  documentCount: number;
}

export interface StepViewModel {
  id: string;
  templateKey: string | null;
  phaseKey: ProjectPhaseKey;
  name: string;
  description: string | null;
  sortOrder: number;
  status: ProjectStepStatus;
  effectiveStatus: ProjectStepStatus;
  dueDate: string | null;
  startedAt: string | null;
  completedAt: string | null;
  assignedUserId: string | null;
  assignedUserName: string | null;
  buildingId: string | null;
  buildingName: string | null;
  decisionNumber: string | null;
  decisionIssuer: string | null;
  decisionDate: string | null;
  decisionValidUntil: string | null;
  notes: string | null;
  version: number;
  items: StepItemViewModel[];
  itemsDone: number;
  children: StepViewModel[];
  hasChildren: boolean;
}

export interface PhaseViewModel {
  key: ProjectPhaseKey;
  order: number;
  state: ProjectPhaseState;
  locked: boolean;
  submittedAt: string | null;
  submittedByUserName: string | null;
  decidedAt: string | null;
  decidedByUserName: string | null;
  returnReason: string | null;
  totalSteps: number;
  completedSteps: number;
  activeSteps: number;
  version: number;
}

export interface ProcessViewModel {
  started: boolean;
  steps: StepViewModel[];
  phases: PhaseViewModel[];
  currentPhaseKey: ProjectPhaseKey;
  progress: number;
  totalSteps: number;
  completedSteps: number;
}

interface Props {
  projectId: string;
  canManage: boolean;
  canSubmitPhase: boolean;
  canApprovePhase: boolean;
  initial: ProcessViewModel;
  members: MemberOption[];
  buildings: BuildingOption[];
  currentUserId: string;
  /** Kad je `true`, prikazuje se pun ekran sa trakom faza i akcijama. */
  fullView?: boolean;
}

function STATUS_TONE(status: ProjectStepStatus): string {
  switch (status) {
    case "COMPLETED":
      return "bg-emerald-100 text-emerald-700 border-emerald-200";
    case "IN_PROGRESS":
      return "bg-sky-100 text-sky-700 border-sky-200";
    case "NOT_APPLICABLE":
      return "bg-neutral-100 text-neutral-500 border-neutral-200";
    default:
      return "bg-slate-50 text-slate-700 border-slate-200";
  }
}

export function ProjectProcessView({
  projectId,
  canManage,
  canSubmitPhase,
  canApprovePhase,
  initial,
  members,
  buildings,
  currentUserId,
  fullView = false,
}: Props) {
  const router = useRouter();
  const t = useT();
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addName, setAddName] = useState("");
  const [addParentId, setAddParentId] = useState<string>("");
  const [addBuildingId, setAddBuildingId] = useState<string>("");
  const [addDescription, setAddDescription] = useState("");
  const [addSaving, setAddSaving] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [selectedPhase, setSelectedPhase] = useState<ProjectPhaseKey>(initial.currentPhaseKey);

  const parentOptions = useMemo(
    () => initial.steps.map((step) => ({ id: step.id, label: stepLabel(step, t) })),
    [initial.steps, t],
  );
  const stepsInSelectedPhase = useMemo(
    () => initial.steps.filter((s) => s.phaseKey === selectedPhase),
    [initial.steps, selectedPhase],
  );
  const selectedPhaseData = useMemo(
    () => initial.phases.find((p) => p.key === selectedPhase) ?? null,
    [initial.phases, selectedPhase],
  );

  function toggleExpanded(id: string) {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  async function onStart() {
    setStartError(null);
    setStarting(true);
    try {
      await apiClient.post(`/projects/${projectId}/process`, { action: "start" });
      router.refresh();
    } catch (err) {
      setStartError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    } finally {
      setStarting(false);
    }
  }

  async function onAddStep(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAddError(null);
    setAddSaving(true);
    try {
      await apiClient.post(`/projects/${projectId}/steps`, {
        name: addName.trim(),
        parentId: addParentId || null,
        buildingId: addBuildingId || null,
        description: addDescription.trim() || null,
      });
      setAddOpen(false);
      setAddName("");
      setAddParentId("");
      setAddBuildingId("");
      setAddDescription("");
      router.refresh();
    } catch (err) {
      setAddError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    } finally {
      setAddSaving(false);
    }
  }

  if (!initial.started) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("process.title")}</CardTitle>
          <p className="mt-1 text-sm text-[var(--color-foreground-muted)]">
            {t("process.subtitle")}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-[var(--color-foreground-muted)]">{t("process.empty")}</p>
          <p className="text-sm">{t("process.startHelp")}</p>
          {canManage ? (
            <div className="flex items-center gap-3">
              <Button type="button" onClick={onStart} disabled={starting}>
                {starting ? t("common.saving") : t("process.startButton")}
              </Button>
              {startError ? <span className="text-sm text-red-700">{startError}</span> : null}
            </div>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  const percent = Math.round(initial.progress * 100);

  // Kompaktni prikaz na strani projekta: kratka kartica + dugme „Otvori
  // tok projekta“. Nema spiska koraka ni trake faza.
  if (!fullView) {
    const current = initial.phases.find((p) => p.key === initial.currentPhaseKey);
    return (
      <Card>
        <CardHeader className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>{t("process.title")}</CardTitle>
            <p className="mt-1 text-sm text-[var(--color-foreground-muted)]">
              {t("process.phases.counter", {
                order: current?.order ?? 1,
                total: initial.phases.length,
              })}{" "}
              ·{" "}
              {t("process.progress", {
                done: initial.completedSteps,
                total: initial.totalSteps,
                percent,
              })}
            </p>
          </div>
          <Button asChild type="button">
            <a href={`/projekti/${projectId}/tok`}>{t("process.openFull")}</a>
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="h-2 w-full rounded-full bg-slate-100">
            <div
              className="h-2 rounded-full bg-emerald-500"
              style={{ width: `${percent}%` }}
              aria-label={`${percent}%`}
            />
          </div>
          {current ? (
            <p className="text-sm">
              {phaseLabel(current.key, t)} ·{" "}
              <span className="text-[var(--color-foreground-muted)]">
                {t(`process.phases.${phaseStateKey(current.state)}` as const)}
              </span>
            </p>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>{t("process.title")}</CardTitle>
            <p className="mt-1 text-sm text-[var(--color-foreground-muted)]">
              {t("process.progress", {
                done: initial.completedSteps,
                total: initial.totalSteps,
                percent,
              })}
            </p>
          </div>
          {canManage &&
          selectedPhaseData &&
          !selectedPhaseData.locked &&
          selectedPhaseData.state === "OPEN" ? (
            <Button type="button" variant="outline" onClick={() => setAddOpen((v) => !v)}>
              {t("process.addStep")}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent>
          <div className="h-2 w-full rounded-full bg-slate-100">
            <div
              className="h-2 rounded-full bg-emerald-500"
              style={{ width: `${percent}%` }}
              aria-label={`${percent}%`}
            />
          </div>
        </CardContent>
      </Card>

      <PhaseBar phases={initial.phases} selectedPhase={selectedPhase} onSelect={setSelectedPhase} />

      {selectedPhaseData ? (
        <PhaseActionsCard
          projectId={projectId}
          phase={selectedPhaseData}
          canSubmit={canSubmitPhase}
          canApprove={canApprovePhase}
          stepsInPhase={stepsInSelectedPhase}
        />
      ) : null}

      {addOpen && canManage ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("process.addStep")}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={onAddStep} className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
                  {t("process.stepName")}
                </label>
                <input
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  required
                  maxLength={160}
                  placeholder={t("process.stepNamePlaceholder")}
                  className="mt-1 h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
                  {t("process.substeps")}
                </label>
                <select
                  value={addParentId}
                  onChange={(e) => setAddParentId(e.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
                >
                  <option value="">{t("process.steps")}</option>
                  {parentOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
                  {t("process.building")}
                </label>
                <select
                  value={addBuildingId}
                  onChange={(e) => setAddBuildingId(e.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
                >
                  <option value="">{t("process.allBuildings")}</option>
                  {buildings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
                  {t("process.description")}
                </label>
                <textarea
                  value={addDescription}
                  onChange={(e) => setAddDescription(e.target.value)}
                  rows={3}
                  maxLength={2000}
                  className="mt-1 w-full rounded-md border border-[var(--color-border)] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="flex items-center gap-2 sm:col-span-2">
                <Button type="submit" disabled={addSaving || !addName.trim()}>
                  {addSaving ? t("common.saving") : t("common.save")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAddOpen(false)}
                  disabled={addSaving}
                >
                  {t("common.cancel")}
                </Button>
                {addError ? <span className="text-sm text-red-700">{addError}</span> : null}
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <ol className="space-y-2">
        {stepsInSelectedPhase.map((step, index) => (
          <StepCard
            key={step.id}
            projectId={projectId}
            step={step}
            index={index + 1}
            parentId={null}
            canManage={
              canManage &&
              !!selectedPhaseData &&
              selectedPhaseData.state === "OPEN" &&
              !selectedPhaseData.locked
            }
            members={members}
            buildings={buildings}
            expanded={expanded}
            onToggle={toggleExpanded}
            currentUserId={currentUserId}
          />
        ))}
        {stepsInSelectedPhase.length === 0 ? (
          <li className="rounded-lg border border-dashed border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-6 text-center text-sm text-[var(--color-foreground-muted)]">
            {t("process.empty")}
          </li>
        ) : null}
      </ol>
    </div>
  );
}

function phaseStateKey(state: ProjectPhaseState): "locked" | "open" | "submitted" | "approved" {
  switch (state) {
    case "SUBMITTED":
      return "submitted";
    case "APPROVED":
      return "approved";
    default:
      return "open";
  }
}

function PhaseBar({
  phases,
  selectedPhase,
  onSelect,
}: {
  phases: PhaseViewModel[];
  selectedPhase: ProjectPhaseKey;
  onSelect: (key: ProjectPhaseKey) => void;
}) {
  const t = useT();
  return (
    <Card>
      <CardContent className="py-3">
        <ol className="flex flex-wrap items-stretch gap-2">
          {phases.map((phase) => {
            const active = phase.key === selectedPhase;
            const tone =
              phase.state === "APPROVED"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : phase.state === "SUBMITTED"
                  ? "border-amber-200 bg-amber-50 text-amber-900"
                  : phase.locked
                    ? "border-neutral-200 bg-neutral-50 text-neutral-500"
                    : "border-sky-200 bg-sky-50 text-sky-900";
            return (
              <li key={phase.key} className="min-w-[180px] flex-1">
                <button
                  type="button"
                  onClick={() => onSelect(phase.key)}
                  className={`block w-full rounded-lg border px-3 py-2 text-left transition hover:brightness-95 ${tone} ${active ? "ring-2 ring-[var(--color-ring)]" : ""}`}
                  aria-current={active ? "step" : undefined}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs opacity-70">
                      {t("process.phases.counter", {
                        order: phase.order,
                        total: phases.length,
                      })}
                    </span>
                    <span className="rounded-full border border-current px-2 py-0.5 text-[10px] tracking-wide uppercase">
                      {t(
                        `process.phases.${phase.locked && phase.state === "OPEN" ? "locked" : phaseStateKey(phase.state)}` as const,
                      )}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-sm font-medium">
                    {phaseLabel(phase.key, t)}
                  </div>
                  <div className="mt-0.5 text-xs opacity-80">
                    {t("process.progress", {
                      done: phase.completedSteps,
                      total: phase.totalSteps,
                      percent: phase.totalSteps
                        ? Math.round((phase.completedSteps / phase.totalSteps) * 100)
                        : 0,
                    })}
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}

function PhaseActionsCard({
  projectId,
  phase,
  canSubmit,
  canApprove,
  stepsInPhase,
}: {
  projectId: string;
  phase: PhaseViewModel;
  canSubmit: boolean;
  canApprove: boolean;
  stepsInPhase: StepViewModel[];
}) {
  const t = useT();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [reasonOpen, setReasonOpen] = useState<"return" | "reopen" | null>(null);

  const blockingCount = useMemo(() => {
    const flat = (arr: StepViewModel[]): StepViewModel[] =>
      arr.flatMap((s) => [s, ...flat(s.children ?? [])]);
    return flat(stepsInPhase).filter(
      (s) => s.effectiveStatus !== "COMPLETED" && s.effectiveStatus !== "NOT_APPLICABLE",
    ).length;
  }, [stepsInPhase]);

  async function run(action: "submit" | "approve" | "return" | "reopen") {
    setError(null);
    setSaving(true);
    try {
      await apiClient.post(`/projects/${projectId}/phases/${phase.key}`, {
        action,
        reason: action === "return" || action === "reopen" ? reason.trim() : undefined,
      });
      setReason("");
      setReasonOpen(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    } finally {
      setSaving(false);
    }
  }

  const bannerKey: "lockedBanner" | "submittedBanner" | "approvedBanner" | "openBanner" =
    phase.locked && phase.state === "OPEN"
      ? "lockedBanner"
      : phase.state === "SUBMITTED"
        ? "submittedBanner"
        : phase.state === "APPROVED"
          ? "approvedBanner"
          : "openBanner";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {phaseLabel(phase.key, t)} ·{" "}
          <span className="text-sm font-normal text-[var(--color-foreground-muted)]">
            {t(`process.phases.${phaseStateKey(phase.state)}` as const)}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-[var(--color-foreground-muted)]">
          {t(`process.phases.${bannerKey}` as const)}
        </p>
        {phase.state === "APPROVED" && phase.decidedAt ? (
          <p>
            {t("process.phases.approvedBy", {
              name: phase.decidedByUserName ?? "",
              date: formatDate(phase.decidedAt),
            })}
          </p>
        ) : null}
        {phase.state === "SUBMITTED" && phase.submittedAt ? (
          <p>
            {t("process.phases.submittedBy", {
              name: phase.submittedByUserName ?? "",
              date: formatDate(phase.submittedAt),
            })}
          </p>
        ) : null}
        {phase.returnReason ? (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
            {phase.returnReason}
          </p>
        ) : null}

        {error ? <p className="text-red-700">{error}</p> : null}

        <div className="flex flex-wrap items-center gap-2">
          {phase.state === "OPEN" && !phase.locked && canSubmit ? (
            <>
              <Button
                type="button"
                onClick={() => run("submit")}
                disabled={saving || blockingCount > 0}
              >
                {saving ? t("common.saving") : t("process.phases.submitButton")}
              </Button>
              <span className="text-xs text-[var(--color-foreground-muted)]">
                {blockingCount > 0
                  ? t("process.phases.submitBlockedActive")
                  : t("process.phases.submitHelp")}
              </span>
            </>
          ) : null}

          {phase.state === "SUBMITTED" && canApprove ? (
            <>
              <Button type="button" onClick={() => run("approve")} disabled={saving}>
                {saving ? t("common.saving") : t("process.phases.approveButton")}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setReasonOpen("return")}
                disabled={saving}
              >
                {t("process.phases.returnButton")}
              </Button>
            </>
          ) : null}

          {phase.state === "APPROVED" && canApprove ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => setReasonOpen("reopen")}
              disabled={saving}
            >
              {t("process.phases.reopenButton")}
            </Button>
          ) : null}
        </div>

        {reasonOpen ? (
          <div className="space-y-2 rounded-md border border-[var(--color-border)] bg-white p-3">
            <label className="text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
              {t(
                reasonOpen === "return"
                  ? "process.phases.returnReasonLabel"
                  : "process.phases.reopenReasonLabel",
              )}
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              maxLength={2000}
              placeholder={t(
                reasonOpen === "return"
                  ? "process.phases.returnReasonPlaceholder"
                  : "process.phases.reopenReasonPlaceholder",
              )}
              className="w-full rounded-md border border-[var(--color-border)] bg-white px-3 py-2 text-sm"
            />
            <div className="flex items-center gap-2">
              <Button
                type="button"
                onClick={() => run(reasonOpen)}
                disabled={saving || !reason.trim()}
              >
                {saving ? t("common.saving") : t("common.save")}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setReasonOpen(null);
                  setReason("");
                }}
                disabled={saving}
              >
                {t("common.cancel")}
              </Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

/**
 * Boja i ikona statusa u krugu-badge-u. Mapiramo sve statuse na par
 * (tačka ili ✓ ili —), sa jasnim tonovima koje korisnik prepoznaje i
 * kad ne čita naslov.
 */
function statusCircleTone(status: ProjectStepStatus): {
  bg: string;
  text: string;
  icon: string;
} {
  switch (status) {
    case "COMPLETED":
      return { bg: "bg-emerald-500", text: "text-white", icon: "✓" };
    case "IN_PROGRESS":
      return { bg: "bg-sky-500", text: "text-white", icon: "•" };
    case "NOT_APPLICABLE":
      return { bg: "bg-neutral-300", text: "text-neutral-700", icon: "—" };
    default:
      return {
        bg: "bg-white border border-[var(--color-border-strong)]",
        text: "text-slate-500",
        icon: "",
      };
  }
}

type StepTab = "overview" | "documents" | "comments";

function StepCard({
  projectId,
  step,
  index,
  parentId,
  canManage,
  members,
  buildings,
  expanded,
  onToggle,
  currentUserId,
}: {
  projectId: string;
  step: StepViewModel;
  index: number;
  parentId: string | null;
  canManage: boolean;
  members: MemberOption[];
  buildings: BuildingOption[];
  expanded: Record<string, boolean>;
  onToggle: (id: string) => void;
  currentUserId: string;
}) {
  const t = useT();
  const open = expanded[step.id] ?? false;
  const [tab, setTab] = useState<StepTab>("overview");
  const isOverdue =
    step.dueDate &&
    step.effectiveStatus !== "COMPLETED" &&
    step.effectiveStatus !== "NOT_APPLICABLE"
      ? new Date(step.dueDate).getTime() < Date.now()
      : false;
  const effective = step.effectiveStatus;
  const items = step.items;
  const itemsTotal = items.length;
  const itemsDone = step.itemsDone;
  const assignee =
    step.assignedUserName ?? members.find((m) => m.id === step.assignedUserId)?.name ?? null;

  const circle = statusCircleTone(effective);

  return (
    <li
      className={`overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] shadow-sm ${parentId ? "ml-6" : ""}`}
    >
      {/* ── Header ────────────────────────────────────────────────── */}
      <button
        type="button"
        onClick={() => onToggle(step.id)}
        aria-expanded={open}
        aria-label={open ? t("process.stepClose") : t("process.stepOpen")}
        className="flex w-full flex-wrap items-start justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--color-surface-inset)]"
      >
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span
            className={`mt-0.5 inline-flex h-8 w-8 flex-none items-center justify-center rounded-full text-sm font-semibold tabular-nums ${circle.bg} ${circle.text}`}
            aria-hidden
          >
            {circle.icon || (parentId ? `${index}` : `${index}`)}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-[var(--color-foreground)]">
                {parentId ? `${index}. ` : `${index}. `}
                {stepLabel(step, t)}
              </span>
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_TONE(effective)}`}
              >
                {t(`process.statuses.${effective}` as const)}
              </span>
              {isOverdue ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
                  <span aria-hidden>⏰</span> {t("process.overdueLabel")}
                </span>
              ) : null}
            </div>
            {stepDescription(step, t) ? (
              <div className="mt-0.5 line-clamp-2 text-xs text-[var(--color-foreground-muted)]">
                {stepDescription(step, t)}
              </div>
            ) : null}
            {/* Meta chip red — ispod naslova, uvek vidljiv i kada nije otvoreno */}
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-foreground-muted)]">
              <span className="inline-flex items-center gap-1">
                <span aria-hidden>📅</span>
                {step.dueDate ? formatDate(step.dueDate) : t("process.metaDueNone")}
              </span>
              <span className="inline-flex items-center gap-1">
                <span aria-hidden>👤</span>
                {assignee ?? t("process.metaAssigneeNone")}
              </span>
              {step.buildingName ? (
                <span className="inline-flex items-center gap-1">
                  <span aria-hidden>🏢</span>
                  {step.buildingName}
                </span>
              ) : null}
              {!step.hasChildren ? (
                <span className="inline-flex items-center gap-1">
                  <span aria-hidden>📎</span>
                  {itemsTotal > 0
                    ? t("process.metaDocsSummary", { done: itemsDone, total: itemsTotal })
                    : t("process.metaDocsNone")}
                </span>
              ) : null}
            </div>
          </div>
        </div>
        <span
          className="pd-chevron mt-1 flex h-7 w-7 flex-none items-center justify-center rounded-full border border-[var(--color-border)] bg-white text-xs text-[var(--color-foreground-muted)]"
          data-open={open ? "true" : "false"}
          aria-hidden
        >
          ▾
        </span>
      </button>

      {/* ── Otvoreni deo: tabs + sadržaj ─────────────────────────── */}
      {open ? (
        <div className="pd-reveal border-t border-[var(--color-border)] bg-[var(--color-surface-inset)]">
          {/* Tab bar */}
          <div className="flex gap-1 border-b border-[var(--color-border)] bg-white px-2 pt-2">
            <StepTabButton
              active={tab === "overview"}
              onClick={() => setTab("overview")}
              label={t("process.tabOverview")}
            />
            <StepTabButton
              active={tab === "documents"}
              onClick={() => setTab("documents")}
              label={
                itemsTotal > 0
                  ? t("process.docsTabWithCount", { done: itemsDone, total: itemsTotal })
                  : t("process.tabDocuments")
              }
            />
            <StepTabButton
              active={tab === "comments"}
              onClick={() => setTab("comments")}
              label={t("process.tabComments")}
            />
          </div>

          <div key={tab} className="pd-reveal space-y-4 px-4 py-4" role="tabpanel">
            {tab === "overview" ? (
              <StepEditor
                projectId={projectId}
                step={step}
                canManage={canManage}
                members={members}
                buildings={buildings}
              />
            ) : null}

            {tab === "documents" ? (
              <div className="space-y-4">
                {!step.hasChildren ? (
                  <StepItemsList projectId={projectId} step={step} canManage={canManage} />
                ) : null}
                <StepAttachments
                  entityType="ProjectStep"
                  entityId={step.id}
                  canManage={canManage}
                  place="step"
                />
              </div>
            ) : null}

            {tab === "comments" ? (
              <section className="rounded-lg border border-[var(--color-border)] bg-white p-4">
                <SectionIntro
                  title={t("process.commentsHeading")}
                  hint={t("process.commentsHint")}
                />
                <div className="mt-3">
                  <CommentThread
                    entityType="ProjectStep"
                    entityId={step.id}
                    currentUserId={currentUserId}
                  />
                </div>
              </section>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* ── Podkoraci ────────────────────────────────────────────── */}
      {step.children.length > 0 ? (
        <ol className="space-y-2 border-t border-[var(--color-border)] bg-[var(--color-surface-inset)] px-4 py-4">
          {step.children.map((child, i) => (
            <StepCard
              key={child.id}
              projectId={projectId}
              step={child}
              index={i + 1}
              parentId={step.id}
              canManage={canManage}
              members={members}
              buildings={buildings}
              expanded={expanded}
              onToggle={onToggle}
              currentUserId={currentUserId}
            />
          ))}
        </ol>
      ) : null}
    </li>
  );
}

function StepTabButton({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-selected={active}
      role="tab"
      className={`-mb-px rounded-t-md border border-b-0 px-3 py-2 text-sm font-medium ${
        active
          ? "border-[var(--color-border)] bg-white font-semibold text-[var(--color-brand-800)] shadow-[inset_0_-2px_0_var(--color-brand-600)]"
          : "border-transparent text-[var(--color-foreground-muted)] hover:bg-white/60 hover:text-[var(--color-foreground)]"
      }`}
    >
      {label}
    </button>
  );
}

function StepEditor({
  projectId,
  step,
  canManage,
  members,
  buildings,
}: {
  projectId: string;
  step: StepViewModel;
  canManage: boolean;
  members: MemberOption[];
  buildings: BuildingOption[];
}) {
  const t = useT();
  const router = useRouter();
  const [status, setStatus] = useState<ProjectStepStatus>(step.status);
  const [dueDate, setDueDate] = useState(step.dueDate ?? "");
  const [assignedUserId, setAssignedUserId] = useState(step.assignedUserId ?? "");
  const [buildingId, setBuildingId] = useState(step.buildingId ?? "");
  const [notes, setNotes] = useState(step.notes ?? "");
  const [decisionNumber, setDecisionNumber] = useState(step.decisionNumber ?? "");
  const [decisionIssuer, setDecisionIssuer] = useState(step.decisionIssuer ?? "");
  const [decisionDate, setDecisionDate] = useState(step.decisionDate ?? "");
  const [decisionValidUntil, setDecisionValidUntil] = useState(step.decisionValidUntil ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function onSave() {
    setError(null);
    setSaving(true);
    try {
      await apiClient.patch(`/project-steps/${step.id}`, {
        version: step.version,
        patch: {
          status: step.hasChildren ? undefined : status,
          dueDate: dueDate ? dueDate : null,
          assignedUserId: assignedUserId || null,
          buildingId: buildingId || null,
          notes: notes.trim() || null,
          decisionNumber: decisionNumber.trim() || null,
          decisionIssuer: decisionIssuer.trim() || null,
          decisionDate: decisionDate || null,
          decisionValidUntil: decisionValidUntil || null,
        },
      });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!confirm(t("process.deleteStepConfirm"))) return;
    setError(null);
    setDeleting(true);
    try {
      await apiClient.delete(`/project-steps/${step.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
      setDeleting(false);
    }
  }

  const inputCls =
    "h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)] disabled:bg-slate-50 disabled:text-slate-500";

  return (
    <div className="space-y-4">
      {/* ── Stanje koraka ───────────────────────────────────────── */}
      <section className="rounded-lg border border-[var(--color-border)] bg-white p-4 shadow-sm">
        <SectionIntro title={t("process.statusSection")} hint={t("process.statusSectionHint")} />
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {!step.hasChildren ? (
            <Field label={t("process.status")}>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ProjectStepStatus)}
                disabled={!canManage}
                className={inputCls}
              >
                {STEP_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t(`process.statuses.${s}` as const)}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          <Field label={t("process.due")}>
            <input
              type="date"
              value={dueDate ?? ""}
              onChange={(e) => setDueDate(e.target.value)}
              disabled={!canManage}
              className={inputCls}
            />
          </Field>
          <Field label={t("process.assigned")}>
            <select
              value={assignedUserId}
              onChange={(e) => setAssignedUserId(e.target.value)}
              disabled={!canManage}
              className={inputCls}
            >
              <option value="">—</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </Field>
          {buildings.length > 0 ? (
            <Field label={t("process.building")}>
              <select
                value={buildingId}
                onChange={(e) => setBuildingId(e.target.value)}
                disabled={!canManage}
                className={inputCls}
              >
                <option value="">{t("process.allBuildings")}</option>
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
        </div>
      </section>

      {/* ── Rešenje / ugovor (collapsible) ─────────────────────── */}
      <details className="group rounded-lg border border-[var(--color-border)] bg-white shadow-sm">
        <summary className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-4 py-3 text-sm font-medium hover:bg-[var(--color-surface-inset)]">
          <span className="inline-flex items-center gap-2">
            <span aria-hidden>📄</span>
            {t("process.decisionGroup")}
          </span>
          <span className="pd-chevron text-xs text-[var(--color-foreground-muted)]" aria-hidden>
            ▾
          </span>
        </summary>
        <div className="grid gap-3 border-t border-[var(--color-border)] px-4 py-4 sm:grid-cols-2">
          <Field label={t("process.decisionNumber")}>
            <input
              value={decisionNumber}
              onChange={(e) => setDecisionNumber(e.target.value)}
              maxLength={80}
              disabled={!canManage}
              className={inputCls}
            />
          </Field>
          <Field label={t("process.decisionIssuer")}>
            <input
              value={decisionIssuer}
              onChange={(e) => setDecisionIssuer(e.target.value)}
              maxLength={160}
              disabled={!canManage}
              className={inputCls}
            />
          </Field>
          <Field label={t("process.decisionDate")}>
            <input
              type="date"
              value={decisionDate ?? ""}
              onChange={(e) => setDecisionDate(e.target.value)}
              disabled={!canManage}
              className={inputCls}
            />
          </Field>
          <Field label={t("process.decisionValidUntil")}>
            <input
              type="date"
              value={decisionValidUntil ?? ""}
              onChange={(e) => setDecisionValidUntil(e.target.value)}
              disabled={!canManage}
              className={inputCls}
            />
          </Field>
        </div>
      </details>

      {/* ── Napomene ─────────────────────────────────────────────── */}
      <section className="rounded-lg border border-[var(--color-border)] bg-white p-4 shadow-sm">
        <Field label={t("common.notes")}>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            maxLength={2000}
            disabled={!canManage}
            placeholder={canManage ? "—" : undefined}
            className="w-full rounded-md border border-[var(--color-border)] bg-white px-3 py-2 text-sm shadow-sm focus:ring-2 focus:ring-[var(--color-ring)] focus:outline-none disabled:bg-slate-50"
          />
        </Field>
      </section>

      {/* ── Akcije ─────────────────────────────────────────────── */}
      {canManage ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" onClick={onSave} disabled={saving}>
            {saving ? t("common.saving") : t("common.saveChanges")}
          </Button>
          {!step.hasChildren || step.templateKey === null ? (
            <Button
              type="button"
              variant="outline"
              onClick={onDelete}
              disabled={deleting || saving}
            >
              {t("process.deleteStep")}
            </Button>
          ) : null}
          {error ? <span className="text-sm text-red-700">{error}</span> : null}
        </div>
      ) : null}
    </div>
  );
}

function StepItemsList({
  projectId,
  step,
  canManage,
}: {
  projectId: string;
  step: StepViewModel;
  canManage: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [newLabel, setNewLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openItem, setOpenItem] = useState<string | null>(null);

  async function onAdd() {
    if (!newLabel.trim()) return;
    setError(null);
    setSaving(true);
    try {
      await apiClient.post(`/project-steps/${step.id}/items`, { label: newLabel.trim() });
      setNewLabel("");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    } finally {
      setSaving(false);
    }
  }

  async function onToggleRequired(itemId: string, nextNotRequired: boolean) {
    try {
      await apiClient.patch(`/project-step-items/${itemId}`, { notRequired: nextNotRequired });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    }
  }

  async function onDelete(itemId: string) {
    if (!confirm(t("process.deleteItemConfirm"))) return;
    try {
      await apiClient.delete(`/project-step-items/${itemId}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t("common.unexpectedError"));
    }
  }

  return (
    <section className="rounded-lg border border-[var(--color-border)] bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <SectionIntro
          title={t("process.requiredItemsHeading")}
          hint={t("process.requiredItemsHint")}
        />
        {step.items.length > 0 ? (
          <span className="shrink-0 rounded-full border border-[var(--color-border)] bg-[var(--color-surface-inset)] px-2 py-0.5 text-xs text-[var(--color-foreground-muted)]">
            {t("process.itemsCount", {
              done: step.itemsDone,
              total: step.items.length,
            })}
          </span>
        ) : null}
      </div>
      {step.items.length === 0 ? (
        <p className="mt-3 rounded-md border border-dashed border-[var(--color-border)] bg-[var(--color-surface-inset)] px-3 py-4 text-center text-sm text-[var(--color-foreground-muted)]">
          {t("process.itemsEmpty")}
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-[var(--color-border)] rounded-md border border-[var(--color-border)]">
          {step.items.map((item) => {
            const isOpen = openItem === item.id;
            const hasFile = item.documentCount > 0;
            return (
              <li key={item.id} className="bg-white text-sm first:rounded-t-md last:rounded-b-md">
                <div className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  {/* Statusni krug levo — ✓ ako ima fajl, ○ inače */}
                  <span
                    className={`inline-flex h-6 w-6 flex-none items-center justify-center rounded-full text-xs font-semibold ${
                      item.notRequired
                        ? "bg-neutral-200 text-neutral-500"
                        : hasFile
                          ? "bg-emerald-500 text-white"
                          : "border border-[var(--color-border-strong)] bg-white text-slate-400"
                    }`}
                    aria-hidden
                    title={hasFile ? t("process.itemHasFile") : t("process.itemNoFile")}
                  >
                    {item.notRequired ? "—" : hasFile ? "✓" : "○"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`truncate ${item.notRequired ? "text-[var(--color-foreground-muted)] line-through" : ""}`}
                    >
                      {itemLabel(item, t)}
                      {item.notRequired ? (
                        <span className="ml-2 rounded-full border border-neutral-200 bg-neutral-50 px-1.5 py-0.5 text-[10px] tracking-wide text-neutral-600 uppercase">
                          {t("process.itemNotRequired")}
                        </span>
                      ) : null}
                    </div>
                    <div className="text-xs text-[var(--color-foreground-muted)]">
                      {hasFile
                        ? t("process.itemSavedCount", { count: item.documentCount })
                        : t("process.itemAttachHint")}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      variant={hasFile ? "outline" : "primary"}
                      size="sm"
                      onClick={() => setOpenItem(isOpen ? null : item.id)}
                    >
                      {isOpen
                        ? t("common.close")
                        : hasFile
                          ? t("process.itemFilesCount", { count: item.documentCount })
                          : t("process.itemOpenFiles")}
                    </Button>
                    {canManage ? (
                      <StepItemMenu
                        notRequired={item.notRequired}
                        onToggleRequired={() => onToggleRequired(item.id, !item.notRequired)}
                        onDelete={() => onDelete(item.id)}
                      />
                    ) : null}
                  </div>
                </div>
                {isOpen ? (
                  <div className="border-t border-[var(--color-border)] bg-[var(--color-surface-inset)] px-3 py-3">
                    <StepAttachments
                      entityType="ProjectStepItem"
                      entityId={item.id}
                      canManage={canManage}
                      place="item"
                      subject={itemLabel(item, t)}
                      onChange={() => router.refresh()}
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {canManage ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder={t("process.itemLabel")}
            maxLength={160}
            className="h-10 flex-1 rounded-md border border-[var(--color-border)] bg-white px-3 text-sm shadow-sm focus:ring-2 focus:ring-[var(--color-ring)] focus:outline-none"
          />
          <Button
            type="button"
            variant="outline"
            onClick={onAdd}
            disabled={saving || !newLabel.trim()}
          >
            + {t("process.itemAdd")}
          </Button>
        </div>
      ) : null}
      {error ? <div className="mt-2 text-sm text-red-700">{error}</div> : null}
    </section>
  );
}

/** Mali dropdown: „Nije potrebno / Potrebno" + „Obriši" za stavku. */
function StepItemMenu({
  notRequired,
  onToggleRequired,
  onDelete,
}: {
  notRequired: boolean;
  onToggleRequired: () => void;
  onDelete: () => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("process.stepHeaderMoreActions")}
        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--color-border)] bg-white text-[var(--color-foreground-muted)] hover:bg-[var(--color-surface-inset)]"
      >
        ⋮
      </button>
      {open ? (
        <>
          {/* backdrop za klik van menija */}
          <button
            type="button"
            tabIndex={-1}
            aria-hidden
            className="fixed inset-0 z-10 cursor-default"
            onClick={() => setOpen(false)}
          />
          <div
            role="menu"
            className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-md border border-[var(--color-border)] bg-white shadow-lg"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onToggleRequired();
              }}
              className="block w-full px-3 py-2 text-left text-sm hover:bg-[var(--color-surface-inset)]"
            >
              {notRequired ? t("process.itemRequired") : t("process.itemNotRequired")}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onDelete();
              }}
              className="block w-full border-t border-[var(--color-border)] px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50"
            >
              {t("common.remove")}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}

function SectionIntro({ title, hint }: { title: string; hint: string }) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-[var(--color-foreground)]">{title}</h3>
      <p className="mt-1 text-sm text-[var(--color-foreground-muted)]">{hint}</p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
        {label}
      </span>
      {children}
    </label>
  );
}
