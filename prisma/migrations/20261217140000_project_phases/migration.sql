-- Faze "Toka projekta": 5 numerisanih faza sa potvrdom vlasnika.
-- Dodaje se tabela project_phase, novi enum ProjectPhaseState i kolona
-- project_step.phaseKey (oznaka faze top-level koraka). Postojeći
-- podaci se ne diraju: phaseKey se popunjava po poznatim šiframa iz
-- šablona, ručno dodatim koracima se ne upisuje nijedna faza (fallback
-- u aplikaciji je `phase-3`).

CREATE TYPE "ProjectPhaseState" AS ENUM ('OPEN', 'SUBMITTED', 'APPROVED');

CREATE TABLE "project_phase" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "phaseKey" TEXT NOT NULL,
  "state" "ProjectPhaseState" NOT NULL DEFAULT 'OPEN',
  "submittedByUserId" TEXT,
  "submittedAt" TIMESTAMP(3),
  "decidedByUserId" TEXT,
  "decidedAt" TIMESTAMP(3),
  "returnReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 0,

  CONSTRAINT "project_phase_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "project_phase_projectId_phaseKey_key"
  ON "project_phase"("projectId", "phaseKey");
CREATE INDEX "project_phase_organizationId_state_idx"
  ON "project_phase"("organizationId", "state");

ALTER TABLE "project_phase"
  ADD CONSTRAINT "project_phase_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "project_phase"
  ADD CONSTRAINT "project_phase_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "project"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "project_phase"
  ADD CONSTRAINT "project_phase_submittedByUserId_fkey"
  FOREIGN KEY ("submittedByUserId") REFERENCES "user"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "project_phase"
  ADD CONSTRAINT "project_phase_decidedByUserId_fkey"
  FOREIGN KEY ("decidedByUserId") REFERENCES "user"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Oznaka faze top-level koraka. Null znači "van faza" (podkorak ili
-- stari ručno dodat korak). Aplikacioni sloj računa fazu podkoraka iz
-- `parentId`.
ALTER TABLE "project_step" ADD COLUMN "phaseKey" TEXT;

-- Popuna phaseKey za postojeće projekte po poznatim šiframa iz šablona.
-- Podkoraci (parentId IS NOT NULL) i ručno dodati koraci (templateKey IS NULL)
-- ostaju bez vrednosti — aplikacija zna da ih pretvori u fazu.
UPDATE "project_step"
SET "phaseKey" = CASE "templateKey"
  WHEN 'land' THEN 'phase-1'
  WHEN 'location-conditions' THEN 'phase-2'
  WHEN 'pgd' THEN 'phase-2'
  WHEN 'building-permit' THEN 'phase-2'
  WHEN 'pzi' THEN 'phase-2'
  WHEN 'permit-report' THEN 'phase-2'
  WHEN 'works' THEN 'phase-3'
  WHEN 'sales' THEN 'phase-3'
  WHEN 'address-parcels' THEN 'phase-3'
  WHEN 'utilities' THEN 'phase-3'
  WHEN 'etaziranje' THEN 'phase-3'
  WHEN 'credit-docs' THEN 'phase-3'
  WHEN 'energy-certificate' THEN 'phase-4'
  WHEN 'final-contracts' THEN 'phase-4'
  WHEN 'technical-acceptance' THEN 'phase-4'
  WHEN 'manager-contract' THEN 'phase-4'
  WHEN 'handover-minutes' THEN 'phase-4'
  WHEN 'use-permit' THEN 'phase-5'
  WHEN 'clauses' THEN 'phase-5'
  ELSE NULL
END
WHERE "parentId" IS NULL;

CREATE INDEX "project_step_projectId_phaseKey_idx"
  ON "project_step"("projectId", "phaseKey");

-- Postojeći projekti dobijaju 5 otvorenih faza. Prva se smatra aktivnom
-- dok vlasnik ne potvrdi. Aplikacija radi lenjo kreiranje za nove
-- projekte; ovde popunjavamo samo one koji već imaju bar jedan korak.
INSERT INTO "project_phase"
  ("id", "organizationId", "projectId", "phaseKey", "state", "createdAt", "updatedAt")
SELECT
  substr(md5(random()::text || ps."projectId" || p.phase_key), 1, 24) AS "id",
  ps."organizationId",
  ps."projectId",
  p.phase_key AS "phaseKey",
  'OPEN'::"ProjectPhaseState" AS "state",
  CURRENT_TIMESTAMP AS "createdAt",
  CURRENT_TIMESTAMP AS "updatedAt"
FROM (
  SELECT DISTINCT "organizationId", "projectId" FROM "project_step"
) ps
CROSS JOIN (
  VALUES ('phase-1'), ('phase-2'), ('phase-3'), ('phase-4'), ('phase-5')
) AS p(phase_key)
ON CONFLICT ("projectId", "phaseKey") DO NOTHING;
