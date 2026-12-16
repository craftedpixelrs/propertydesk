-- Faza 4 "Toka projekta": nove kolone na prodaji za ključne datume
-- koji utiču na statuse koraka `credit-docs` i `clauses`. Nullable
-- kolone, postojeći podaci se ne diraju.

ALTER TABLE "sale"
  ADD COLUMN "creditDocsSentAt" DATE,
  ADD COLUMN "clauseIssuedAt"   DATE;
