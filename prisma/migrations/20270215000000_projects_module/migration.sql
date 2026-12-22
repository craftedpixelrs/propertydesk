-- =============================================================================
-- Faza 6 — Projects modul: šabloni, zavisnosti, učesnici, custom polja,
-- nedostaci, automatizacije, verzije dokumenata, prilagođeni statusi.
--
-- Pravila:
--   - Sve dodavanje tabela i kolona je IDEMPOTENTNO (IF NOT EXISTS).
--   - Nijedna postojeća tabela se ne menja (expand-contract).
--   - Enumeri se dodaju kroz DO $$ blokove zbog Postgres ograničenja.
-- =============================================================================

-- ENUMERI -----------------------------------------------------------------

DO $$ BEGIN
  CREATE TYPE "ProjectTemplateKind" AS ENUM ('SYSTEM', 'ORG');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ProjectStepDependencyKind" AS ENUM (
    'FINISH_TO_START',
    'START_TO_START',
    'FINISH_TO_FINISH',
    'START_TO_FINISH'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ProjectParticipantRole" AS ENUM (
    'OWNER',
    'MANAGER',
    'CONTRACTOR',
    'CONSULTANT',
    'SUPERVISOR',
    'APPROVER',
    'OBSERVER',
    'OTHER'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ProjectCustomFieldType" AS ENUM (
    'TEXT',
    'LONG_TEXT',
    'NUMBER',
    'DATE',
    'BOOLEAN',
    'SELECT',
    'URL'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ProjectDefectSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ProjectDefectStatus" AS ENUM (
    'OPEN',
    'IN_PROGRESS',
    'RESOLVED',
    'REJECTED',
    'CLOSED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ProjectAutomationTrigger" AS ENUM (
    'STEP_COMPLETED',
    'STEP_STARTED',
    'PHASE_APPROVED',
    'DEFECT_OPENED',
    'DUE_DATE_APPROACHING'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ProjectAutomationAction" AS ENUM (
    'CREATE_TASK',
    'NOTIFY_PARTICIPANT',
    'SET_NEXT_STEP_STATUS',
    'SEND_WEBHOOK'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- TABLES ------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "project_template" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT,
  "kind" "ProjectTemplateKind" NOT NULL DEFAULT 'ORG',
  "name" TEXT NOT NULL,
  "description" TEXT,
  "systemKey" TEXT,
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "completionThreshold" DECIMAL(4, 3) NOT NULL DEFAULT 0.80,
  "archivedAt" TIMESTAMP(3),
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_template_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "project_template_systemKey_key"
  ON "project_template" ("systemKey");
CREATE INDEX IF NOT EXISTS "project_template_org_kind_archived_idx"
  ON "project_template" ("organizationId", "kind", "archivedAt");

CREATE TABLE IF NOT EXISTS "project_template_phase" (
  "id" TEXT PRIMARY KEY,
  "templateId" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "gated" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "project_template_phase_template_fk"
    FOREIGN KEY ("templateId") REFERENCES "project_template" ("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "project_template_phase_template_key"
  ON "project_template_phase" ("templateId", "key");
CREATE INDEX IF NOT EXISTS "project_template_phase_template_sort_idx"
  ON "project_template_phase" ("templateId", "sortOrder");

CREATE TABLE IF NOT EXISTS "project_template_step" (
  "id" TEXT PRIMARY KEY,
  "templateId" TEXT NOT NULL,
  "phaseId" TEXT,
  "key" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "parentKey" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "perBuilding" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "project_template_step_template_fk"
    FOREIGN KEY ("templateId") REFERENCES "project_template" ("id") ON DELETE CASCADE,
  CONSTRAINT "project_template_step_phase_fk"
    FOREIGN KEY ("phaseId") REFERENCES "project_template_phase" ("id") ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "project_template_step_template_key"
  ON "project_template_step" ("templateId", "key");
CREATE INDEX IF NOT EXISTS "project_template_step_template_phase_sort_idx"
  ON "project_template_step" ("templateId", "phaseId", "sortOrder");

CREATE TABLE IF NOT EXISTS "project_template_item" (
  "id" TEXT PRIMARY KEY,
  "stepId" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isRequired" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "project_template_item_step_fk"
    FOREIGN KEY ("stepId") REFERENCES "project_template_step" ("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "project_template_item_step_key"
  ON "project_template_item" ("stepId", "key");
CREATE INDEX IF NOT EXISTS "project_template_item_step_sort_idx"
  ON "project_template_item" ("stepId", "sortOrder");

CREATE TABLE IF NOT EXISTS "project_step_dependency" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "predecessorStepId" TEXT NOT NULL,
  "successorStepId" TEXT NOT NULL,
  "kind" "ProjectStepDependencyKind" NOT NULL DEFAULT 'FINISH_TO_START',
  "lagDays" INTEGER NOT NULL DEFAULT 0,
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_step_dependency_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE,
  CONSTRAINT "project_step_dependency_project_fk"
    FOREIGN KEY ("projectId") REFERENCES "project" ("id") ON DELETE CASCADE,
  CONSTRAINT "project_step_dependency_pred_fk"
    FOREIGN KEY ("predecessorStepId") REFERENCES "project_step" ("id") ON DELETE CASCADE,
  CONSTRAINT "project_step_dependency_succ_fk"
    FOREIGN KEY ("successorStepId") REFERENCES "project_step" ("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "project_step_dependency_pair"
  ON "project_step_dependency" ("predecessorStepId", "successorStepId");
CREATE INDEX IF NOT EXISTS "project_step_dependency_project_idx"
  ON "project_step_dependency" ("projectId");
CREATE INDEX IF NOT EXISTS "project_step_dependency_org_project_idx"
  ON "project_step_dependency" ("organizationId", "projectId");

CREATE TABLE IF NOT EXISTS "project_participant" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "userId" TEXT,
  "partyId" TEXT,
  "role" "ProjectParticipantRole" NOT NULL DEFAULT 'OBSERVER',
  "displayName" TEXT,
  "responsibilityNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_participant_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE,
  CONSTRAINT "project_participant_project_fk"
    FOREIGN KEY ("projectId") REFERENCES "project" ("id") ON DELETE CASCADE,
  CONSTRAINT "project_participant_user_fk"
    FOREIGN KEY ("userId") REFERENCES "user" ("id") ON DELETE SET NULL,
  CONSTRAINT "project_participant_party_fk"
    FOREIGN KEY ("partyId") REFERENCES "project_party" ("id") ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS "project_participant_project_role_idx"
  ON "project_participant" ("projectId", "role");
CREATE INDEX IF NOT EXISTS "project_participant_org_user_idx"
  ON "project_participant" ("organizationId", "userId");

CREATE TABLE IF NOT EXISTS "project_custom_field_definition" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "helpText" TEXT,
  "type" "ProjectCustomFieldType" NOT NULL DEFAULT 'TEXT',
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isRequired" BOOLEAN NOT NULL DEFAULT false,
  "options" JSONB NOT NULL DEFAULT '{}',
  "archivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_cfd_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "project_cfd_org_key"
  ON "project_custom_field_definition" ("organizationId", "key");
CREATE INDEX IF NOT EXISTS "project_cfd_org_archived_idx"
  ON "project_custom_field_definition" ("organizationId", "archivedAt");

CREATE TABLE IF NOT EXISTS "project_custom_field_value" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "definitionId" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "updatedByUserId" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_cfv_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE,
  CONSTRAINT "project_cfv_project_fk"
    FOREIGN KEY ("projectId") REFERENCES "project" ("id") ON DELETE CASCADE,
  CONSTRAINT "project_cfv_definition_fk"
    FOREIGN KEY ("definitionId") REFERENCES "project_custom_field_definition" ("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "project_cfv_project_definition"
  ON "project_custom_field_value" ("projectId", "definitionId");
CREATE INDEX IF NOT EXISTS "project_cfv_org_project_idx"
  ON "project_custom_field_value" ("organizationId", "projectId");

CREATE TABLE IF NOT EXISTS "project_defect" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "stepId" TEXT,
  "buildingId" TEXT,
  "unitId" TEXT,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "severity" "ProjectDefectSeverity" NOT NULL DEFAULT 'MEDIUM',
  "status" "ProjectDefectStatus" NOT NULL DEFAULT 'OPEN',
  "reportedByUserId" TEXT,
  "assignedToUserId" TEXT,
  "assignedToPartyId" TEXT,
  "dueDate" DATE,
  "resolvedAt" TIMESTAMP(3),
  "resolutionNote" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_defect_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE,
  CONSTRAINT "project_defect_project_fk"
    FOREIGN KEY ("projectId") REFERENCES "project" ("id") ON DELETE CASCADE,
  CONSTRAINT "project_defect_step_fk"
    FOREIGN KEY ("stepId") REFERENCES "project_step" ("id") ON DELETE SET NULL,
  CONSTRAINT "project_defect_building_fk"
    FOREIGN KEY ("buildingId") REFERENCES "building" ("id") ON DELETE SET NULL,
  CONSTRAINT "project_defect_unit_fk"
    FOREIGN KEY ("unitId") REFERENCES "unit" ("id") ON DELETE SET NULL,
  CONSTRAINT "project_defect_reporter_fk"
    FOREIGN KEY ("reportedByUserId") REFERENCES "user" ("id") ON DELETE SET NULL,
  CONSTRAINT "project_defect_assignee_fk"
    FOREIGN KEY ("assignedToUserId") REFERENCES "user" ("id") ON DELETE SET NULL,
  CONSTRAINT "project_defect_party_fk"
    FOREIGN KEY ("assignedToPartyId") REFERENCES "project_party" ("id") ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS "project_defect_project_status_idx"
  ON "project_defect" ("projectId", "status");
CREATE INDEX IF NOT EXISTS "project_defect_org_status_sev_idx"
  ON "project_defect" ("organizationId", "status", "severity");
CREATE INDEX IF NOT EXISTS "project_defect_assignee_idx"
  ON "project_defect" ("assignedToUserId");

CREATE TABLE IF NOT EXISTS "project_automation_rule" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "projectId" TEXT,
  "name" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "trigger" "ProjectAutomationTrigger" NOT NULL,
  "action" "ProjectAutomationAction" NOT NULL,
  "triggerParams" JSONB NOT NULL DEFAULT '{}',
  "actionParams" JSONB NOT NULL DEFAULT '{}',
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_automation_rule_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE,
  CONSTRAINT "project_automation_rule_project_fk"
    FOREIGN KEY ("projectId") REFERENCES "project" ("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "project_automation_rule_org_enabled_trigger_idx"
  ON "project_automation_rule" ("organizationId", "enabled", "trigger");
CREATE INDEX IF NOT EXISTS "project_automation_rule_project_trigger_idx"
  ON "project_automation_rule" ("projectId", "trigger");

CREATE TABLE IF NOT EXISTS "document_version" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "documentId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "fileName" TEXT NOT NULL,
  "originalFileName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "storageKey" TEXT NOT NULL,
  "encryptedDek" TEXT,
  "uploadedByUserId" TEXT,
  "uploadNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "document_version_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE,
  CONSTRAINT "document_version_document_fk"
    FOREIGN KEY ("documentId") REFERENCES "document" ("id") ON DELETE CASCADE,
  CONSTRAINT "document_version_uploader_fk"
    FOREIGN KEY ("uploadedByUserId") REFERENCES "user" ("id") ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "document_version_doc_version"
  ON "document_version" ("documentId", "version");
CREATE INDEX IF NOT EXISTS "document_version_org_doc_idx"
  ON "document_version" ("organizationId", "documentId");

CREATE TABLE IF NOT EXISTS "project_status_definition" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "color" TEXT NOT NULL DEFAULT '#64748b',
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "archivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_status_definition_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "project_status_definition_org_key"
  ON "project_status_definition" ("organizationId", "key");
CREATE INDEX IF NOT EXISTS "project_status_definition_org_archived_idx"
  ON "project_status_definition" ("organizationId", "archivedAt");
