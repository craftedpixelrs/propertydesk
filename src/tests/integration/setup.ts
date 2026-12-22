/**
 * Integration test setup.
 *
 * Očekuje:
 *   - DATABASE_URL i DIRECT_URL su postavljeni na lokalni test Postgres
 *     (NIKAD na produkciju).
 *   - Šema je već migrirana (`pnpm prisma migrate deploy`).
 *
 * Svaki test fajl treba sam da napravi `beforeEach` koji wipe-uje relevantne
 * tabele. Ovaj setup samo zabrani bezbednosni lanac:
 *   - ako DATABASE_URL miriše na produkciju, test se obori odmah.
 */

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL mora biti postavljen pre integracionih testova.");
}

const forbidden = [
  "supabase.co",
  "neon.tech",
  "propertydesk.app",
  "propertydesk.rs",
];
const url = process.env.DATABASE_URL;
for (const bad of forbidden) {
  if (url.includes(bad)) {
    throw new Error(
      `Integracioni testovi odbijaju DATABASE_URL koji sadrži "${bad}" — izgleda kao produkcija.`,
    );
  }
}
if (!url.includes("localhost") && !url.includes("127.0.0.1") && !url.includes("db:")) {
  throw new Error(
    "Integracioni testovi očekuju lokalnu (localhost/docker) bazu. Prekinute mere zaštite.",
  );
}
