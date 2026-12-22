-- =============================================================================
-- Faza 8 — Integracije: module outbox tabela.
-- Aditivno. Ne menja ni jednu postojeću tabelu.
-- =============================================================================

DO $$ BEGIN
  CREATE TYPE "OutboxEventStatus" AS ENUM (
    'PENDING', 'DELIVERED', 'FAILED', 'SKIPPED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "module_outbox_event" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "contract" TEXT NOT NULL,
  "fromModuleId" TEXT NOT NULL,
  "toModuleId" TEXT NOT NULL,
  "aggregateType" TEXT,
  "aggregateId" TEXT,
  "payload" JSONB NOT NULL DEFAULT '{}',
  "metadata" JSONB NOT NULL DEFAULT '{}',
  "status" "OutboxEventStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 10,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastError" TEXT,
  "deliveredAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "module_outbox_event_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "module_outbox_event_idempotency_key"
  ON "module_outbox_event" ("idempotencyKey");
CREATE INDEX IF NOT EXISTS "module_outbox_event_org_status_next_idx"
  ON "module_outbox_event" ("organizationId", "status", "nextAttemptAt");
CREATE INDEX IF NOT EXISTS "module_outbox_event_contract_status_idx"
  ON "module_outbox_event" ("contract", "status");
CREATE INDEX IF NOT EXISTS "module_outbox_event_from_to_status_idx"
  ON "module_outbox_event" ("fromModuleId", "toModuleId", "status");
CREATE INDEX IF NOT EXISTS "module_outbox_event_aggregate_idx"
  ON "module_outbox_event" ("aggregateType", "aggregateId");
