import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

/**
 * Prisma client singleton.
 *
 * Uses the standard `pg` driver adapter so the app remains portable to any
 * PostgreSQL provider. The pooled Neon connection string
 * (`DATABASE_URL`) is used here at runtime; Prisma migrations use the direct
 * connection through `prisma.config.ts`.
 *
 * PII flip-reads (dekripcija JMBG / IBAN / PIB / broja racuna) se rade
 * eksplicitno u servisima kroz `withBuyerPii` / `readBankAccountPii` /
 * `readProjectPartyPii` iz `@/server/security/read-encrypted`, a NE kroz
 * globalnu Prisma `result` ekstenziju — jer ta ekstenzija menja
 * inferirani tip `$transaction(tx)` u desetinama internih servisa.
 *
 * No Neon-specific feature is used - swapping the connection string is
 * enough to move to a different Postgres host.
 */

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

function createPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not defined");
  }

  const adapter = new PrismaPg({ connectionString });

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export const prisma: PrismaClient = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
