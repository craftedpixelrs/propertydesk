-- Faza 9: paketi kao podaci — razlikuj STANDARD/CUSTOM/PILOT/TRIAL.
-- Default STANDARD, pa postojeći redovi ostaju nepromenjeni po ponašanju.

DO $$ BEGIN
  CREATE TYPE "SaaSPlanKind" AS ENUM ('STANDARD', 'CUSTOM', 'PILOT', 'TRIAL');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "saas_plan"
  ADD COLUMN IF NOT EXISTS "kind" "SaaSPlanKind" NOT NULL DEFAULT 'STANDARD';
