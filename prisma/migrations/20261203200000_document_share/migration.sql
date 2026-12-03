-- Emailed document links. Null expiresAt means the link stays valid until revoked.

CREATE TABLE "document_share" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "documentId" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "recipientUserId" TEXT NOT NULL,
  "recipientEmail" TEXT NOT NULL,
  "recipientName" TEXT NOT NULL,
  "createdByUserId" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "lastOpenedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "document_share_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "document_share_token_key" ON "document_share"("token");

CREATE INDEX "document_share_organizationId_documentId_idx"
  ON "document_share"("organizationId", "documentId");

ALTER TABLE "document_share"
  ADD CONSTRAINT "document_share_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "document_share"
  ADD CONSTRAINT "document_share_documentId_fkey"
  FOREIGN KEY ("documentId") REFERENCES "document"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "document_share"
  ADD CONSTRAINT "document_share_recipientUserId_fkey"
  FOREIGN KEY ("recipientUserId") REFERENCES "user"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "document_share"
  ADD CONSTRAINT "document_share_createdByUserId_fkey"
  FOREIGN KEY ("createdByUserId") REFERENCES "user"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
