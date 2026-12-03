-- Payment notices are one row per channel, with the send outcome.
-- Existing rows are the emails that already went out.

ALTER TABLE "buyer_notice"
  ADD COLUMN "channel" TEXT NOT NULL DEFAULT 'EMAIL',
  ADD COLUMN "status" TEXT NOT NULL DEFAULT 'SENT',
  ADD COLUMN "providerMessageId" TEXT,
  ADD COLUMN "deliveryStatus" TEXT,
  ADD COLUMN "error" TEXT;

DROP INDEX "buyer_notice_kind_entityId_key";

CREATE UNIQUE INDEX "buyer_notice_kind_entityId_channel_key"
  ON "buyer_notice"("kind", "entityId", "channel");

CREATE INDEX "buyer_notice_providerMessageId_idx"
  ON "buyer_notice"("providerMessageId");

CREATE TABLE "organization_viber" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "senderName" TEXT,
  "senderPhone" TEXT,
  "authTokenEncrypted" TEXT,
  "webhookSecretEncrypted" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "organization_viber_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "organization_viber_organizationId_key"
  ON "organization_viber"("organizationId");

ALTER TABLE "organization_viber"
  ADD CONSTRAINT "organization_viber_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
