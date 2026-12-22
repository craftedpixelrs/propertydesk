-- =============================================================================
-- Faza 7 — Finance modul: kategorije, troškovni centri, budžeti, izlazni
-- dokumenti, obaveze, potraživanja, krediti, cash flow.
--
-- Sve je ADITIVNO. Postojeća `project_expense` i `project_expense_payment`
-- se NE menjaju.
-- =============================================================================

-- ENUMERI -----------------------------------------------------------------

DO $$ BEGIN
  CREATE TYPE "FinanceCategoryKind" AS ENUM ('EXPENSE', 'REVENUE', 'TRANSFER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "CostCenterKind" AS ENUM (
    'PROJECT', 'DEPARTMENT', 'BUILDING', 'PHASE', 'OTHER'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "BudgetScope" AS ENUM (
    'PROJECT', 'PHASE', 'BUILDING', 'COST_CENTER'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "BudgetStatus" AS ENUM ('DRAFT', 'APPROVED', 'CLOSED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "OutgoingInvoiceStatus" AS ENUM (
    'DRAFT', 'ISSUED', 'SENT', 'PAID', 'PARTIALLY_PAID', 'CANCELED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ObligationStatus" AS ENUM (
    'OPEN', 'SCHEDULED', 'SETTLED', 'OVERDUE', 'WRITTEN_OFF'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ReceivableStatus" AS ENUM (
    'OPEN', 'INVOICED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'OVERDUE', 'WRITTEN_OFF'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "LoanKind" AS ENUM (
    'BANK_LOAN', 'MORTGAGE', 'PRIVATE_LOAN', 'LEASING'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "LoanStatus" AS ENUM ('ACTIVE', 'PAID_OFF', 'DEFAULTED', 'CANCELED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "CashflowDirection" AS ENUM ('INFLOW', 'OUTFLOW');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "CashflowKind" AS ENUM ('PLAN', 'ACTUAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- TABELE ------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "finance_category" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "kind" "FinanceCategoryKind" NOT NULL DEFAULT 'EXPENSE',
  "key" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "parentId" TEXT,
  "legacyEnum" TEXT,
  "color" TEXT NOT NULL DEFAULT '#94a3b8',
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "archivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "finance_category_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE,
  CONSTRAINT "finance_category_parent_fk"
    FOREIGN KEY ("parentId") REFERENCES "finance_category" ("id") ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "finance_category_org_kind_key"
  ON "finance_category" ("organizationId", "kind", "key");
CREATE INDEX IF NOT EXISTS "finance_category_org_kind_archived_idx"
  ON "finance_category" ("organizationId", "kind", "archivedAt");
CREATE INDEX IF NOT EXISTS "finance_category_parent_idx"
  ON "finance_category" ("parentId");

CREATE TABLE IF NOT EXISTS "cost_center" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "kind" "CostCenterKind" NOT NULL DEFAULT 'OTHER',
  "key" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "projectId" TEXT,
  "buildingId" TEXT,
  "archivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cost_center_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "cost_center_org_key"
  ON "cost_center" ("organizationId", "key");
CREATE INDEX IF NOT EXISTS "cost_center_org_kind_archived_idx"
  ON "cost_center" ("organizationId", "kind", "archivedAt");

CREATE TABLE IF NOT EXISTS "project_budget" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "scope" "BudgetScope" NOT NULL DEFAULT 'PROJECT',
  "name" TEXT NOT NULL,
  "description" TEXT,
  "status" "BudgetStatus" NOT NULL DEFAULT 'DRAFT',
  "totalAmount" DECIMAL(16, 2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'EUR',
  "startDate" DATE,
  "endDate" DATE,
  "isActive" BOOLEAN NOT NULL DEFAULT false,
  "approvedByUserId" TEXT,
  "approvedAt" TIMESTAMP(3),
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "version" INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT "project_budget_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE,
  CONSTRAINT "project_budget_project_fk"
    FOREIGN KEY ("projectId") REFERENCES "project" ("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "project_budget_org_project_active_idx"
  ON "project_budget" ("organizationId", "projectId", "isActive");
CREATE INDEX IF NOT EXISTS "project_budget_org_status_idx"
  ON "project_budget" ("organizationId", "status");

CREATE TABLE IF NOT EXISTS "project_budget_line" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "budgetId" TEXT NOT NULL,
  "phaseKey" TEXT,
  "buildingId" TEXT,
  "categoryId" TEXT,
  "costCenterId" TEXT,
  "description" TEXT NOT NULL,
  "plannedAmount" DECIMAL(16, 2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'EUR',
  "notes" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_budget_line_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE,
  CONSTRAINT "project_budget_line_budget_fk"
    FOREIGN KEY ("budgetId") REFERENCES "project_budget" ("id") ON DELETE CASCADE,
  CONSTRAINT "project_budget_line_category_fk"
    FOREIGN KEY ("categoryId") REFERENCES "finance_category" ("id") ON DELETE SET NULL,
  CONSTRAINT "project_budget_line_cc_fk"
    FOREIGN KEY ("costCenterId") REFERENCES "cost_center" ("id") ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS "project_budget_line_budget_sort_idx"
  ON "project_budget_line" ("budgetId", "sortOrder");
CREATE INDEX IF NOT EXISTS "project_budget_line_org_category_idx"
  ON "project_budget_line" ("organizationId", "categoryId");
CREATE INDEX IF NOT EXISTS "project_budget_line_org_cc_idx"
  ON "project_budget_line" ("organizationId", "costCenterId");

CREATE TABLE IF NOT EXISTS "outgoing_invoice" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "projectId" TEXT,
  "partyId" TEXT,
  "number" TEXT NOT NULL,
  "issueDate" DATE NOT NULL,
  "dueDate" DATE,
  "status" "OutgoingInvoiceStatus" NOT NULL DEFAULT 'DRAFT',
  "currency" TEXT NOT NULL DEFAULT 'EUR',
  "subtotal" DECIMAL(16, 2) NOT NULL,
  "vatAmount" DECIMAL(16, 2) NOT NULL DEFAULT 0,
  "totalAmount" DECIMAL(16, 2) NOT NULL,
  "notes" TEXT,
  "issuedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "outgoing_invoice_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE,
  CONSTRAINT "outgoing_invoice_project_fk"
    FOREIGN KEY ("projectId") REFERENCES "project" ("id") ON DELETE SET NULL,
  CONSTRAINT "outgoing_invoice_party_fk"
    FOREIGN KEY ("partyId") REFERENCES "project_party" ("id") ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "outgoing_invoice_org_number"
  ON "outgoing_invoice" ("organizationId", "number");
CREATE INDEX IF NOT EXISTS "outgoing_invoice_org_status_issue_idx"
  ON "outgoing_invoice" ("organizationId", "status", "issueDate");
CREATE INDEX IF NOT EXISTS "outgoing_invoice_project_idx"
  ON "outgoing_invoice" ("projectId");

CREATE TABLE IF NOT EXISTS "outgoing_invoice_line" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "invoiceId" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "quantity" DECIMAL(14, 4) NOT NULL DEFAULT 1,
  "unitPrice" DECIMAL(16, 4) NOT NULL,
  "vatRate" DECIMAL(5, 2) NOT NULL DEFAULT 0,
  "lineTotal" DECIMAL(16, 2) NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "outgoing_invoice_line_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE,
  CONSTRAINT "outgoing_invoice_line_invoice_fk"
    FOREIGN KEY ("invoiceId") REFERENCES "outgoing_invoice" ("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "outgoing_invoice_line_invoice_sort_idx"
  ON "outgoing_invoice_line" ("invoiceId", "sortOrder");

CREATE TABLE IF NOT EXISTS "loan" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "projectId" TEXT,
  "parcelId" TEXT,
  "partyId" TEXT,
  "kind" "LoanKind" NOT NULL DEFAULT 'BANK_LOAN',
  "status" "LoanStatus" NOT NULL DEFAULT 'ACTIVE',
  "reference" TEXT NOT NULL,
  "lender" TEXT NOT NULL,
  "principalAmount" DECIMAL(16, 2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'EUR',
  "interestRate" DECIMAL(6, 3),
  "startDate" DATE NOT NULL,
  "endDate" DATE,
  "notes" TEXT,
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "loan_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE,
  CONSTRAINT "loan_project_fk"
    FOREIGN KEY ("projectId") REFERENCES "project" ("id") ON DELETE SET NULL,
  CONSTRAINT "loan_parcel_fk"
    FOREIGN KEY ("parcelId") REFERENCES "project_parcel" ("id") ON DELETE SET NULL,
  CONSTRAINT "loan_party_fk"
    FOREIGN KEY ("partyId") REFERENCES "project_party" ("id") ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "loan_org_reference"
  ON "loan" ("organizationId", "reference");
CREATE INDEX IF NOT EXISTS "loan_org_status_idx"
  ON "loan" ("organizationId", "status");
CREATE INDEX IF NOT EXISTS "loan_project_idx"
  ON "loan" ("projectId");
CREATE INDEX IF NOT EXISTS "loan_parcel_idx"
  ON "loan" ("parcelId");

CREATE TABLE IF NOT EXISTS "loan_payment" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "loanId" TEXT NOT NULL,
  "paidAt" DATE NOT NULL,
  "principalPart" DECIMAL(16, 2) NOT NULL,
  "interestPart" DECIMAL(16, 2) NOT NULL DEFAULT 0,
  "feesPart" DECIMAL(16, 2) NOT NULL DEFAULT 0,
  "currency" TEXT NOT NULL DEFAULT 'EUR',
  "reference" TEXT,
  "notes" TEXT,
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "loan_payment_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE,
  CONSTRAINT "loan_payment_loan_fk"
    FOREIGN KEY ("loanId") REFERENCES "loan" ("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "loan_payment_loan_paid_idx"
  ON "loan_payment" ("loanId", "paidAt");

CREATE TABLE IF NOT EXISTS "payable_obligation" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "projectId" TEXT,
  "loanId" TEXT,
  "partyId" TEXT,
  "description" TEXT NOT NULL,
  "dueDate" DATE NOT NULL,
  "amount" DECIMAL(16, 2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'EUR',
  "status" "ObligationStatus" NOT NULL DEFAULT 'OPEN',
  "settledAt" TIMESTAMP(3),
  "settlementNote" TEXT,
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payable_obligation_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE,
  CONSTRAINT "payable_obligation_project_fk"
    FOREIGN KEY ("projectId") REFERENCES "project" ("id") ON DELETE SET NULL,
  CONSTRAINT "payable_obligation_loan_fk"
    FOREIGN KEY ("loanId") REFERENCES "loan" ("id") ON DELETE SET NULL,
  CONSTRAINT "payable_obligation_party_fk"
    FOREIGN KEY ("partyId") REFERENCES "project_party" ("id") ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS "payable_obligation_org_status_due_idx"
  ON "payable_obligation" ("organizationId", "status", "dueDate");
CREATE INDEX IF NOT EXISTS "payable_obligation_project_idx"
  ON "payable_obligation" ("projectId");
CREATE INDEX IF NOT EXISTS "payable_obligation_loan_idx"
  ON "payable_obligation" ("loanId");

CREATE TABLE IF NOT EXISTS "receivable" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "projectId" TEXT,
  "partyId" TEXT,
  "outgoingInvoiceId" TEXT,
  "description" TEXT NOT NULL,
  "expectedDate" DATE,
  "amount" DECIMAL(16, 2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'EUR',
  "status" "ReceivableStatus" NOT NULL DEFAULT 'OPEN',
  "receivedAt" TIMESTAMP(3),
  "receivedAmount" DECIMAL(16, 2),
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "receivable_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE,
  CONSTRAINT "receivable_project_fk"
    FOREIGN KEY ("projectId") REFERENCES "project" ("id") ON DELETE SET NULL,
  CONSTRAINT "receivable_party_fk"
    FOREIGN KEY ("partyId") REFERENCES "project_party" ("id") ON DELETE SET NULL,
  CONSTRAINT "receivable_outgoing_invoice_fk"
    FOREIGN KEY ("outgoingInvoiceId") REFERENCES "outgoing_invoice" ("id") ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS "receivable_org_status_expected_idx"
  ON "receivable" ("organizationId", "status", "expectedDate");
CREATE INDEX IF NOT EXISTS "receivable_project_idx"
  ON "receivable" ("projectId");

CREATE TABLE IF NOT EXISTS "cashflow_entry" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "projectId" TEXT,
  "kind" "CashflowKind" NOT NULL DEFAULT 'ACTUAL',
  "direction" "CashflowDirection" NOT NULL,
  "categoryId" TEXT,
  "costCenterId" TEXT,
  "occurredAt" DATE NOT NULL,
  "amount" DECIMAL(16, 2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'EUR',
  "description" TEXT,
  "sourceType" TEXT,
  "sourceId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cashflow_entry_org_fk"
    FOREIGN KEY ("organizationId") REFERENCES "organization" ("id") ON DELETE CASCADE,
  CONSTRAINT "cashflow_entry_project_fk"
    FOREIGN KEY ("projectId") REFERENCES "project" ("id") ON DELETE SET NULL,
  CONSTRAINT "cashflow_entry_category_fk"
    FOREIGN KEY ("categoryId") REFERENCES "finance_category" ("id") ON DELETE SET NULL,
  CONSTRAINT "cashflow_entry_cc_fk"
    FOREIGN KEY ("costCenterId") REFERENCES "cost_center" ("id") ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS "cashflow_entry_org_kind_occurred_idx"
  ON "cashflow_entry" ("organizationId", "kind", "occurredAt");
CREATE INDEX IF NOT EXISTS "cashflow_entry_org_direction_occurred_idx"
  ON "cashflow_entry" ("organizationId", "direction", "occurredAt");
CREATE INDEX IF NOT EXISTS "cashflow_entry_project_kind_occurred_idx"
  ON "cashflow_entry" ("projectId", "kind", "occurredAt");
CREATE INDEX IF NOT EXISTS "cashflow_entry_source_idx"
  ON "cashflow_entry" ("sourceType", "sourceId");
