import "server-only";

/**
 * Runtime registar handler-a za ugovore između modula (Faza 8).
 *
 * Handleri se registruju u izvršnom okruženju (najčešće pri pokretanju
 * aplikacije kroz `bootstrap-handlers.ts`), a `drainOutbox` ih
 * razrešava po `contract` imenu. Ovo održava module razdvojene:
 * producer ne zna o handleru, samo publish-uje događaj; consumer zna
 * samo svoj deo.
 *
 * Pravila:
 *   - Jedan ugovor → jedan handler (zadnji registrovan pobeđuje, ali
 *     log-uje warning).
 *   - Handler mora biti idempotentan — isti `idempotencyKey` može biti
 *     dostavljen više puta kod retry-a.
 *   - Handler koji baci izuzetak se smatra privremenim neuspehom i
 *     sledi backoff.
 */

export interface OutboxHandlerContext {
  organizationId: string;
  idempotencyKey: string;
  contract: string;
  aggregateType: string | null;
  aggregateId: string | null;
  payload: Record<string, unknown>;
  metadata: Record<string, unknown>;
}

export type OutboxHandler = (ctx: OutboxHandlerContext) => Promise<void>;

const HANDLERS = new Map<string, OutboxHandler>();

export function registerHandler(contract: string, handler: OutboxHandler): void {
  if (HANDLERS.has(contract)) {
    // Dupli registration — upozori, ali zameni.
    // eslint-disable-next-line no-console
    console.warn(
      `[outbox] duplicate handler for contract "${contract}" — replacing.`,
    );
  }
  HANDLERS.set(contract, handler);
}

export function resolveHandler(contract: string): OutboxHandler | null {
  return HANDLERS.get(contract) ?? null;
}

export function listRegisteredContracts(): string[] {
  return Array.from(HANDLERS.keys()).sort();
}

/**
 * Isključivo za testove — isprazni registar.
 */
export function __resetHandlerRegistryForTests(): void {
  HANDLERS.clear();
}
