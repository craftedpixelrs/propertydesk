/**
 * Integration test Vitest config.
 *
 * Razlikuje se od `vitest.config.ts` po tome što:
 *   - uključuje samo fajlove u `src/tests/integration/**`,
 *   - pokreće testove sekvencijalno (jedan po jedan) jer dele bazu,
 *   - traje duže po test fajlu (default 30s),
 *   - koristi Node (ne jsdom) okruženje jer testiramo server kod.
 *
 * Pokretanje:
 *   docker compose -f docker-compose.dev.yml up -d
 *   $env:DATABASE_URL = "postgresql://pd:pd@localhost:55432/propertydesk?schema=public"
 *   $env:DIRECT_URL   = $env:DATABASE_URL
 *   pnpm prisma migrate deploy   # jednom, da podigne šemu
 *   pnpm test:integration
 *
 * U CI-ju: GitHub Actions service container Postgres + `pnpm test:integration`.
 * Testovi ne čitaju produkcione .env fajlove (osim kroz DATABASE_URL koji
 * operator eksplicitno postavi).
 */
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    include: ["src/tests/integration/**/*.test.ts"],
    exclude: ["node_modules", ".next", "e2e", "playwright-report", "test-results"],
    setupFiles: ["./src/tests/integration/setup.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "server-only": path.resolve(__dirname, "./src/tests/shims/server-only.ts"),
    },
  },
});
