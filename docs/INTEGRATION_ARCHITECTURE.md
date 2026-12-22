# Integration Architecture (Faza 8)

Integracije između modula idu kroz **outbox pattern** sa idempotencijom
i exponential backoff retry-jem. Producer modul samo publish-uje
događaj u istoj transakciji sa izvornom mutacijom; consumer modul
registruje handler za ugovor.

## Zašto outbox

- **Idempotencija.** Isti `idempotencyKey` → jedan red. Producer
  smešta `sale.created:<saleId>` i pozive može bezbedno ponavljati.
- **Razdvajanje modula.** Producer ne zna za consumer handler. Kad je
  Finance deaktiviran, Sales i dalje publish-uje; event čeka u SKIPPED
  statusu i vraća se u PENDING posle reaktivacije.
- **Retry sa backoff-om.** Prolazni neuspesi (mreža, deadlock) ne
  prekidaju lanac. Trajni neuspesi posle `maxAttempts` idu u FAILED
  status za ručnu intervenciju.
- **Observability.** Super Admin panel vidi broj redova po
  `(contract, status)` i može da trigeruje replay.

## Tabela `module_outbox_event`

Ključne kolone:
- `idempotencyKey` — `UNIQUE`. Deterministički ključ producer-a.
- `contract` — stabilno ime iz `CONTRACTS` konstante.
- `fromModuleId`, `toModuleId` — za filtriranje po modulima.
- `aggregateType`, `aggregateId` — za forenziku (koji red je uzrok).
- `payload` — JSON koji handler čita; interpretacija je ugovor između
  producer-a i consumer-a.
- `status` — `PENDING`, `DELIVERED`, `FAILED`, `SKIPPED`.
- `attempts`, `maxAttempts`, `nextAttemptAt`, `lastError` — retry
  logika.

## Backoff raspored

Posle `attempts`-tog neuspeha: 1min → 2min → 5min → 15min → 1h → 4h →
24h → ... → FAILED kad `attempts >= maxAttempts` (default 10).

## API

### Producer

```ts
import { publishEvent } from "@/server/services/integrations/outbox.service";
import { CONTRACTS } from "@/server/services/integrations/contracts";

await prisma.$transaction(async (tx) => {
  const payment = await tx.payment.create({ data: {...} });
  await publishEvent({
    organizationId,
    idempotencyKey: `payment.recorded:${payment.id}`,
    contract: CONTRACTS.SALES_PAYMENT_RECORDED,
    fromModuleId: "sales",
    toModuleId: "finance",
    aggregateType: "Payment",
    aggregateId: payment.id,
    payload: {
      paymentId: payment.id,
      amount: payment.amount.toString(),
      currency: payment.currency,
      paidAt: payment.paidAt.toISOString(),
      projectId: payment.projectId,
    },
    tx, // koristi istu transakciju da bi outbox i payment commit-ovali atomično
  });
});
```

### Consumer

```ts
import { registerHandler } from "@/server/services/integrations/handler-registry";
import { CONTRACTS } from "@/server/services/integrations/contracts";

registerHandler(CONTRACTS.SALES_PAYMENT_RECORDED, async (ctx) => {
  // Handler MORA biti idempotentan — ctx.idempotencyKey može biti
  // dostavljen više puta (retry posle timeout-a).
  const payload = ctx.payload as {
    amount: string;
    currency: string;
    paidAt: string;
    paymentId: string;
  };
  await recordCashflow({
    organizationId: ctx.organizationId,
    kind: "ACTUAL",
    direction: "INFLOW",
    amount: payload.amount,
    currency: payload.currency,
    occurredAt: new Date(payload.paidAt),
    sourceType: "payment",
    sourceId: payload.paymentId, // ovo garantuje idempotenciju na strani Finance-a
  });
});
```

### Worker

```ts
import { drainOutbox } from "@/server/services/integrations/outbox.service";

// cron job (npr. svakih 30 sekundi):
const result = await drainOutbox({ batchSize: 50 });
// result = { processed, delivered, failed, skipped }
```

## Reconcile posle reaktivacije

Kad Super Admin reaktivira modul (ACTIVE iz SUSPENDED ili INACTIVE),
`moduli/actions.ts` poziva `reconcileAfterReactivation()` koji sve
SKIPPED događaje sa `toModuleId = <moduleId>` vraća u `PENDING` sa
`nextAttemptAt = now`. Worker ih onda sam obradi.

Zabeleženo u audit log-u pod `platform.module_activated` /
`platform.module_unsuspended` sa `metadata.outboxRequeued = N`.

## Granice modula

Tabela `module_outbox_event` pripada "integrations" sloju (Core) i nije
deo nijednog komercijalnog modula. Deaktivacija Sales/Projects/Finance
NIKAD ne briše outbox redove — oni ostaju i čekaju reaktivaciju.

## Registar ugovora

Trenutno (Faza 8) registrovani ugovori (vidi `src/server/services/
integrations/contracts.ts`):

| Contract | From | To | Opis |
|---|---|---|---|
| `sales-to-finance:payment-recorded` | sales | finance | Nova uplata kupca → cashflow INFLOW. |
| `projects-to-finance:expense-recorded` | projects | finance | Nova uplata izvođaču → cashflow OUTFLOW. |
| `sales-to-projects:sale-created` | sales | projects | Potvrđena prodaja (trenutno stub). |
| `projects-to-sales:phase-approved` | projects | sales | Odobrena faza (trenutno stub). |
| `sales-to-manager:unit-handover` | sales | manager | Primopredaja (trenutno stub). |

## Integration Management panel

`/administracija/integracije` prikazuje:
- Za svaki ugovor: PENDING/DELIVERED/SKIPPED/FAILED brojeve.
- Oznaku da li je handler registrovan (SUCCESS) ili nedostaje
  (WARNING).

Ručni replay FAILED događaja biće dodan u sledećem iteraciji.

## Testovi

`src/server/services/integrations/outbox.service.test.ts`:
- Idempotencija (dupli `publishEvent` → ista id).
- SKIPPED kad handler nije registrovan.
- DELIVERED kad handler uspe.
- Retry sa backoff-om kad handler padne (ispod maxAttempts).
- FAILED trajno kad se maxAttempts dostigne.
- `reconcileAfterReactivation` vraća SKIPPED → PENDING.
