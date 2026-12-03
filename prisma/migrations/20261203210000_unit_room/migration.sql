-- Named rooms of an apartment or a house. The unit total area is their sum.

CREATE TABLE "unit_room" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "unitId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "area" DECIMAL(10,2) NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "unit_room_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "unit_room_unitId_sortOrder_idx" ON "unit_room"("unitId", "sortOrder");

ALTER TABLE "unit_room"
  ADD CONSTRAINT "unit_room_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "unit_room"
  ADD CONSTRAINT "unit_room_unitId_fkey"
  FOREIGN KEY ("unitId") REFERENCES "unit"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
