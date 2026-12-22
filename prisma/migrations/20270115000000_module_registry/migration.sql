-- Modularna platforma — registar modula i funkcionalnosti (Faza 2).
--
-- Dodaju se SAMO nove tabele i NULLABLE kolone na postojećoj
-- `platform_security_settings`. Nijedna postojeća tabela se ne
-- preimenuje, ne gubi kolonu, niti dobija obavezan NOT NULL bez
-- defaulta. Posledica: aplikacija pre ove migracije radi i posle
-- ove migracije (nove tabele su prazne; postojeći kod ih ignoriše).
--
-- Backfill (grandfathered redovi za postojeće organizacije) radi
-- skripta `prisma/scripts/backfill-organization-modules.ts` koja
-- je idempotentna i podržava `--dry-run`.

-- -----------------------------------------------------------------
-- Enumi
-- -----------------------------------------------------------------

DO $$ BEGIN
  CREATE TYPE "ModuleState" AS ENUM (
    'ACTIVE',
    'TRIAL',
    'SUSPENDED',
    'INACTIVE',
    'SCHEDULED_ACTIVATION',
    'SCHEDULED_DEACTIVATION'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ModuleEventKind" AS ENUM (
    'ACTIVATED',
    'DEACTIVATED',
    'SUSPENDED',
    'UNSUSPENDED',
    'TRIAL_STARTED',
    'TRIAL_ENDED',
    'SCHEDULED',
    'SCHEDULE_CANCELED',
    'GRANDFATHERED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "FeatureOverrideState" AS ENUM (
    'ENABLED',
    'DISABLED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- -----------------------------------------------------------------
-- organization_module (per-org per-modul stanje)
-- -----------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "organization_module" (
  "id"                   TEXT        PRIMARY KEY,
  "organizationId"       TEXT        NOT NULL,
  "moduleId"             TEXT        NOT NULL,
  "state"                "ModuleState" NOT NULL DEFAULT 'INACTIVE',
  "grandfathered"        BOOLEAN     NOT NULL DEFAULT FALSE,
  "trialEndsAt"          TIMESTAMP(3),
  "scheduledFor"         TIMESTAMP(3),
  "activatedAt"          TIMESTAMP(3),
  "activatedByUserId"    TEXT,
  "deactivatedAt"        TIMESTAMP(3),
  "deactivatedByUserId"  TEXT,
  "suspendedReason"      TEXT,
  "notes"                TEXT,
  "version"              INTEGER     NOT NULL DEFAULT 1,
  "createdAt"            TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"            TIMESTAMP(3) NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "organization_module_org_module_key"
  ON "organization_module" ("organizationId", "moduleId");
CREATE INDEX IF NOT EXISTS "organization_module_org_state_idx"
  ON "organization_module" ("organizationId", "state");
CREATE INDEX IF NOT EXISTS "organization_module_module_state_idx"
  ON "organization_module" ("moduleId", "state");
CREATE INDEX IF NOT EXISTS "organization_module_scheduled_for_idx"
  ON "organization_module" ("scheduledFor");
CREATE INDEX IF NOT EXISTS "organization_module_trial_ends_at_idx"
  ON "organization_module" ("trialEndsAt");

-- -----------------------------------------------------------------
-- organization_module_event (append-only istorija)
-- -----------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "organization_module_event" (
  "id"             TEXT              PRIMARY KEY,
  "organizationId" TEXT              NOT NULL,
  "moduleId"       TEXT              NOT NULL,
  "kind"           "ModuleEventKind" NOT NULL,
  "previousState"  "ModuleState",
  "newState"       "ModuleState",
  "effectiveAt"    TIMESTAMP(3),
  "reason"         TEXT,
  "actorUserId"    TEXT,
  "metadata"       JSONB             NOT NULL DEFAULT '{}'::jsonb,
  "createdAt"      TIMESTAMP(3)      NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "organization_module_event_org_created_at_idx"
  ON "organization_module_event" ("organizationId", "createdAt");
CREATE INDEX IF NOT EXISTS "organization_module_event_module_created_at_idx"
  ON "organization_module_event" ("moduleId", "createdAt");

-- -----------------------------------------------------------------
-- platform_feature_flag (globalni on/off)
-- -----------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "platform_feature_flag" (
  "id"              TEXT         PRIMARY KEY,
  "featureId"       TEXT         NOT NULL,
  "enabled"         BOOLEAN      NOT NULL DEFAULT TRUE,
  "description"     TEXT,
  "updatedByUserId" TEXT,
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"       TIMESTAMP(3) NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "platform_feature_flag_feature_id_key"
  ON "platform_feature_flag" ("featureId");

-- -----------------------------------------------------------------
-- organization_feature_override (per-org nadjačavanje)
-- -----------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "organization_feature_override" (
  "id"             TEXT                   PRIMARY KEY,
  "organizationId" TEXT                   NOT NULL,
  "featureId"      TEXT                   NOT NULL,
  "state"          "FeatureOverrideState" NOT NULL,
  "grandfathered"  BOOLEAN                NOT NULL DEFAULT FALSE,
  "reason"         TEXT,
  "setByUserId"    TEXT,
  "createdAt"      TIMESTAMP(3)           NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"      TIMESTAMP(3)           NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "organization_feature_override_org_feature_key"
  ON "organization_feature_override" ("organizationId", "featureId");
CREATE INDEX IF NOT EXISTS "organization_feature_override_org_idx"
  ON "organization_feature_override" ("organizationId");
CREATE INDEX IF NOT EXISTS "organization_feature_override_feature_idx"
  ON "organization_feature_override" ("featureId");

-- -----------------------------------------------------------------
-- platform_security_settings — dodaje se moduleAuthzMode (default `shadow`)
-- i `extras`/`updatedByUserId`.
-- -----------------------------------------------------------------
--
-- Dodaju se nullable / defaultovane kolone kako postojeći singleton red
-- (ako već postoji iz prethodne migracije) ostaje validan bez izmena.

ALTER TABLE "platform_security_settings"
  ADD COLUMN IF NOT EXISTS "moduleAuthzMode" TEXT NOT NULL DEFAULT 'shadow',
  ADD COLUMN IF NOT EXISTS "extras"          JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS "updatedByUserId" TEXT;
