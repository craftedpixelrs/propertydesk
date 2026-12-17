import "server-only";

import { Prisma } from "@prisma/client";

import { prisma } from "@/server/db/prisma";
import { logger } from "@/server/logger";
import { notify } from "@/server/services/notifications.service";

/**
 * Project-process reminders — once-a-day pass that materialises CRM tasks for
 * two project deadlines so operators see them in `/zadaci`, in the calendar,
 * and in the in-app badge without having to open each project manually:
 *
 *   1. `ProjectStep.dueDate` in the next 7 days (not yet done / skipped)
 *      → task with `sourceKey = "project-step-due:<stepId>"`.
 *   2. `ProjectStep.decisionValidUntil` in the next 30 days
 *      → task with `sourceKey = "permit-expiry:<stepId>"`.
 *
 * Tasks are idempotent — the `(organizationId, sourceKey)` unique on `Task`
 * guarantees one task per step deadline and per step permit expiry. A P2002
 * on insert simply means the task is already there from a previous run.
 *
 * Both reminder kinds need an assignee. We prefer the step's own
 * `assignedUserId`; otherwise we fall back to the project's
 * `createdByUserId` (the person who set up the project). If neither is
 * available we skip the step — a reminder with no human owner would
 * just rot in the queue.
 */

const STEP_DUE_WINDOW_DAYS = 7;
const PERMIT_EXPIRY_WINDOW_DAYS = 30;

async function createOnce(data: Prisma.TaskUncheckedCreateInput): Promise<boolean> {
  try {
    await prisma.task.create({ data });
    return true;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return false;
    }
    throw err;
  }
}

export async function runProjectDeadlineReminders(): Promise<{
  processed: number;
  errors: number;
}> {
  const now = new Date();
  const stepHorizon = new Date(now.getTime() + STEP_DUE_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const permitHorizon = new Date(now.getTime() + PERMIT_EXPIRY_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  let processed = 0;
  let errors = 0;

  const dueSteps = await prisma.projectStep.findMany({
    where: {
      dueDate: { gte: now, lte: stepHorizon },
      status: { notIn: ["COMPLETED", "NOT_APPLICABLE"] },
    },
    take: 400,
    select: {
      id: true,
      organizationId: true,
      projectId: true,
      name: true,
      assignedUserId: true,
      dueDate: true,
      project: {
        select: { name: true, createdByUserId: true },
      },
    },
  });

  for (const step of dueSteps) {
    if (!step.dueDate) continue;
    const assignedUserId = step.assignedUserId ?? step.project.createdByUserId;
    if (!assignedUserId) continue;
    try {
      const created = await createOnce({
        organizationId: step.organizationId,
        sourceKey: `project-step-due:${step.id}`,
        title: `Rok u toku projekta · ${step.name}`,
        description: step.project.name,
        assignedUserId,
        createdByUserId: assignedUserId,
        projectId: step.projectId,
        dueAt: step.dueDate,
        priority: "HIGH",
      });
      if (created) {
        processed++;
        // Nove uloge (Rukovodilac, Saradnik) nemaju ekran Zadaci pa im
        // in-app obaveštenje nosi podsećanje.
        await notify({
          organizationId: step.organizationId,
          userId: assignedUserId,
          category: "TASK",
          title: `Rok u toku projekta · ${step.name}`,
          message: step.project.name,
          entityType: "Project",
          entityId: step.projectId,
          actionUrl: `/projekti/${step.projectId}/tok`,
        });
      }
    } catch (err) {
      errors++;
      logger.error("process_reminders.step_due_failed", {
        stepId: step.id,
        error: (err as Error)?.message,
      });
    }
  }

  const expiringPermits = await prisma.projectStep.findMany({
    where: {
      decisionValidUntil: { gte: now, lte: permitHorizon },
    },
    take: 400,
    select: {
      id: true,
      organizationId: true,
      projectId: true,
      name: true,
      assignedUserId: true,
      decisionNumber: true,
      decisionValidUntil: true,
      project: {
        select: { name: true, createdByUserId: true },
      },
    },
  });

  for (const step of expiringPermits) {
    if (!step.decisionValidUntil) continue;
    const assignedUserId = step.assignedUserId ?? step.project.createdByUserId;
    if (!assignedUserId) continue;
    const descriptionParts: string[] = [step.project.name];
    if (step.decisionNumber) descriptionParts.push(step.decisionNumber);
    try {
      const created = await createOnce({
        organizationId: step.organizationId,
        sourceKey: `permit-expiry:${step.id}`,
        title: `Ističe dozvola · ${step.name}`,
        description: descriptionParts.join(" · "),
        assignedUserId,
        createdByUserId: assignedUserId,
        projectId: step.projectId,
        dueAt: step.decisionValidUntil,
        priority: "HIGH",
      });
      if (created) {
        processed++;
        await notify({
          organizationId: step.organizationId,
          userId: assignedUserId,
          category: "TASK",
          title: `Ističe dozvola · ${step.name}`,
          message: descriptionParts.join(" · "),
          entityType: "Project",
          entityId: step.projectId,
          actionUrl: `/projekti/${step.projectId}/tok`,
        });
      }
    } catch (err) {
      errors++;
      logger.error("process_reminders.permit_expiry_failed", {
        stepId: step.id,
        error: (err as Error)?.message,
      });
    }
  }

  return { processed, errors };
}
