-- Faza 1 "Toka projekta": koraci i stavke potrebnih dokumenata po projektu.
-- Samo nove tabele i novi enum. Postojeći podaci se ne diraju.

CREATE TYPE "ProjectStepStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'NOT_APPLICABLE');

CREATE TABLE "project_step" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "parentId" TEXT,
  "templateKey" TEXT,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "status" "ProjectStepStatus" NOT NULL DEFAULT 'NOT_STARTED',
  "buildingId" TEXT,
  "assignedUserId" TEXT,
  "dueDate" DATE,
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "decisionNumber" TEXT,
  "decisionIssuer" TEXT,
  "decisionDate" DATE,
  "decisionValidUntil" DATE,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 0,

  CONSTRAINT "project_step_pkey" PRIMARY KEY ("id")
);

-- Jedna šifra po projektu (za standardni spisak). Sopstveni korak nema šifru.
CREATE UNIQUE INDEX "project_step_projectId_templateKey_key" ON "project_step"("projectId", "templateKey");
CREATE INDEX "project_step_projectId_parentId_sortOrder_idx" ON "project_step"("projectId", "parentId", "sortOrder");
CREATE INDEX "project_step_organizationId_status_dueDate_idx" ON "project_step"("organizationId", "status", "dueDate");

ALTER TABLE "project_step"
  ADD CONSTRAINT "project_step_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "project_step"
  ADD CONSTRAINT "project_step_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "project"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "project_step"
  ADD CONSTRAINT "project_step_parentId_fkey"
  FOREIGN KEY ("parentId") REFERENCES "project_step"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "project_step"
  ADD CONSTRAINT "project_step_buildingId_fkey"
  FOREIGN KEY ("buildingId") REFERENCES "building"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "project_step"
  ADD CONSTRAINT "project_step_assignedUserId_fkey"
  FOREIGN KEY ("assignedUserId") REFERENCES "user"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;


CREATE TABLE "project_step_item" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "stepId" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "templateKey" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "notRequired" BOOLEAN NOT NULL DEFAULT false,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "project_step_item_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "project_step_item_stepId_sortOrder_idx" ON "project_step_item"("stepId", "sortOrder");

ALTER TABLE "project_step_item"
  ADD CONSTRAINT "project_step_item_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "project_step_item"
  ADD CONSTRAINT "project_step_item_stepId_fkey"
  FOREIGN KEY ("stepId") REFERENCES "project_step"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
