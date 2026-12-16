-- Faza 2 "Toka projekta": druge strane (ProjectParty), knjiga troškova
-- (ProjectExpense) i plaćanja na stavke (ProjectExpensePayment).
-- Stari skalarni iznosi na `project` (landCost, constructionCost…) se
-- NE diraju i i dalje služe kao fallback dok neko ne unese stavke po
-- kategoriji.

CREATE TYPE "ProjectPartyKind" AS ENUM (
  'SELLER',
  'CONTRACTOR',
  'CONSULTANT',
  'VENDOR',
  'GOVERNMENT',
  'BANK',
  'OTHER'
);

CREATE TYPE "ProjectExpenseCategory" AS ENUM (
  'LAND',
  'CONSTRUCTION',
  'PERMIT',
  'UTILITY',
  'MARKETING',
  'PROFESSIONAL',
  'TAX',
  'OTHER'
);

CREATE TABLE "project_party" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "kind" "ProjectPartyKind" NOT NULL DEFAULT 'OTHER',
  "taxId" TEXT,
  "address" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "iban" TEXT,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "archivedAt" TIMESTAMP(3),

  CONSTRAINT "project_party_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "project_party_organizationId_name_idx" ON "project_party"("organizationId", "name");
CREATE INDEX "project_party_organizationId_kind_idx" ON "project_party"("organizationId", "kind");

ALTER TABLE "project_party"
  ADD CONSTRAINT "project_party_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;


CREATE TABLE "project_expense" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "stepId" TEXT,
  "partyId" TEXT,
  "category" "ProjectExpenseCategory" NOT NULL DEFAULT 'OTHER',
  "description" TEXT NOT NULL,
  "invoiceNumber" TEXT,
  "invoiceDate" DATE,
  "dueDate" DATE,
  "grossAmount" DECIMAL(16,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'EUR',
  "notes" TEXT,
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "archivedAt" TIMESTAMP(3),

  CONSTRAINT "project_expense_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "project_expense_organizationId_projectId_category_idx" ON "project_expense"("organizationId", "projectId", "category");
CREATE INDEX "project_expense_organizationId_projectId_invoiceDate_idx" ON "project_expense"("organizationId", "projectId", "invoiceDate");
CREATE INDEX "project_expense_stepId_idx" ON "project_expense"("stepId");

ALTER TABLE "project_expense"
  ADD CONSTRAINT "project_expense_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "project_expense"
  ADD CONSTRAINT "project_expense_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "project"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "project_expense"
  ADD CONSTRAINT "project_expense_stepId_fkey"
  FOREIGN KEY ("stepId") REFERENCES "project_step"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "project_expense"
  ADD CONSTRAINT "project_expense_partyId_fkey"
  FOREIGN KEY ("partyId") REFERENCES "project_party"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "project_expense"
  ADD CONSTRAINT "project_expense_createdByUserId_fkey"
  FOREIGN KEY ("createdByUserId") REFERENCES "user"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;


CREATE TABLE "project_expense_payment" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "expenseId" TEXT NOT NULL,
  "paidAt" DATE NOT NULL,
  "amount" DECIMAL(16,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'EUR',
  "method" TEXT,
  "reference" TEXT,
  "notes" TEXT,
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "project_expense_payment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "project_expense_payment_organizationId_expenseId_paidAt_idx"
  ON "project_expense_payment"("organizationId", "expenseId", "paidAt");

ALTER TABLE "project_expense_payment"
  ADD CONSTRAINT "project_expense_payment_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "project_expense_payment"
  ADD CONSTRAINT "project_expense_payment_expenseId_fkey"
  FOREIGN KEY ("expenseId") REFERENCES "project_expense"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "project_expense_payment"
  ADD CONSTRAINT "project_expense_payment_createdByUserId_fkey"
  FOREIGN KEY ("createdByUserId") REFERENCES "user"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
