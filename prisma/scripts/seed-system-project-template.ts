/**
 * Seed sistemskog šablona projekta (Faza 6).
 *
 * Idempotentno. Može se pokrenuti više puta bez posledica.
 *
 * Upotreba:
 *   $env:DATABASE_URL="postgresql://pd:pd@localhost:55432/propertydesk?schema=public"
 *   $env:DIRECT_URL=$env:DATABASE_URL
 *   pnpm tsx prisma/scripts/seed-system-project-template.ts
 */

import { seedSystemProjectTemplate } from "../../src/server/services/projects/templates.service";

async function main() {
  const dbUrl = process.env.DATABASE_URL ?? "";
  if (!dbUrl) {
    console.error("DATABASE_URL nije postavljen.");
    process.exit(2);
  }
  if (/supabase\.co|neon\.tech|propertydesk\.(app|rs)/i.test(dbUrl)) {
    console.error(
      "Odbijam pokretanje nad produkcijom. Postavite lokalni DATABASE_URL (Docker).",
    );
    process.exit(3);
  }

  const result = await seedSystemProjectTemplate();
  console.log(
    `[seed] sistemski šablon ${result.created ? "kreiran" : "ažuriran"}: ` +
      `id=${result.templateId}, phases=${result.phases}, steps=${result.steps}, items=${result.items}`,
  );
}

main()
  .catch((err) => {
    console.error("seed failed:", err);
    process.exit(1);
  });
