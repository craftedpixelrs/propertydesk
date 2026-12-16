-- Faza 3 "Toka projekta": parcele i dogovori sa prodavcima zemljišta.
-- Dodaju se tri nove tabele: project_parcel, land_seller_deal,
-- land_deal_unit_swap. Postojeći podaci se ne diraju.

CREATE TYPE "ParcelMortgageStatus" AS ENUM ('NONE', 'ACTIVE', 'RELEASED');
CREATE TYPE "LandDealType" AS ENUM ('CASH', 'SWAP', 'MIXED');

CREATE TABLE "project_parcel" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "cadastreNumber" TEXT NOT NULL,
  "cadastralMunicipality" TEXT,
  "area" DECIMAL(14,2),
  "address" TEXT,
  "mortgageStatus" "ParcelMortgageStatus" NOT NULL DEFAULT 'NONE',
  "mortgageHolder" TEXT,
  "mortgageAmount" DECIMAL(16,2),
  "mortgageCurrency" TEXT NOT NULL DEFAULT 'EUR',
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "archivedAt" TIMESTAMP(3),

  CONSTRAINT "project_parcel_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "project_parcel_organizationId_projectId_idx" ON "project_parcel"("organizationId", "projectId");
CREATE INDEX "project_parcel_projectId_mortgageStatus_idx" ON "project_parcel"("projectId", "mortgageStatus");

ALTER TABLE "project_parcel"
  ADD CONSTRAINT "project_parcel_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "project_parcel"
  ADD CONSTRAINT "project_parcel_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "project"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;


CREATE TABLE "land_seller_deal" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "parcelId" TEXT,
  "sellerPartyId" TEXT NOT NULL,
  "dealType" "LandDealType" NOT NULL DEFAULT 'CASH',
  "cashAmount" DECIMAL(16,2),
  "cashCurrency" TEXT NOT NULL DEFAULT 'EUR',
  "signedAt" DATE,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "archivedAt" TIMESTAMP(3),

  CONSTRAINT "land_seller_deal_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "land_seller_deal_organizationId_projectId_idx" ON "land_seller_deal"("organizationId", "projectId");
CREATE INDEX "land_seller_deal_sellerPartyId_idx" ON "land_seller_deal"("sellerPartyId");

ALTER TABLE "land_seller_deal"
  ADD CONSTRAINT "land_seller_deal_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "land_seller_deal"
  ADD CONSTRAINT "land_seller_deal_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "project"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "land_seller_deal"
  ADD CONSTRAINT "land_seller_deal_parcelId_fkey"
  FOREIGN KEY ("parcelId") REFERENCES "project_parcel"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "land_seller_deal"
  ADD CONSTRAINT "land_seller_deal_sellerPartyId_fkey"
  FOREIGN KEY ("sellerPartyId") REFERENCES "project_party"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;


CREATE TABLE "land_deal_unit_swap" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "dealId" TEXT NOT NULL,
  "unitId" TEXT NOT NULL,
  "agreedValue" DECIMAL(16,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'EUR',
  "handedOverAt" DATE,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "land_deal_unit_swap_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "land_deal_unit_swap_dealId_unitId_key" ON "land_deal_unit_swap"("dealId", "unitId");
CREATE INDEX "land_deal_unit_swap_organizationId_unitId_idx" ON "land_deal_unit_swap"("organizationId", "unitId");

ALTER TABLE "land_deal_unit_swap"
  ADD CONSTRAINT "land_deal_unit_swap_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "land_deal_unit_swap"
  ADD CONSTRAINT "land_deal_unit_swap_dealId_fkey"
  FOREIGN KEY ("dealId") REFERENCES "land_seller_deal"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "land_deal_unit_swap"
  ADD CONSTRAINT "land_deal_unit_swap_unitId_fkey"
  FOREIGN KEY ("unitId") REFERENCES "unit"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
