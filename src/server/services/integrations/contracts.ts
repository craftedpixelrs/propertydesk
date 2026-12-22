import "server-only";

/**
 * Stabilne šifre ugovora između modula (Faza 8).
 *
 * Svaki ugovor opisuje jedan događaj koji jedan modul objavljuje drugom.
 * Ime ima oblik `<from>-to-<to>:<domain>` da bi u outbox-u i log-ovima
 * bilo jasno ko šta šalje i kome.
 *
 * Dodavanje novog ugovora:
 *   1. Dodati konstantu ovde sa jasnom dokumentacijom payload-a.
 *   2. Deklarisati ugovor u manifestu producer modula pod `contracts`.
 *   3. Registrovati handler u `src/server/services/integrations/
 *      bootstrap-handlers.ts` ili u fajlu consumer modula.
 *   4. Sa producer strane pozvati `publishEvent()` u transakciji koja
 *      upisuje izvorni agregat.
 */

export const CONTRACTS = {
  SALES_PAYMENT_RECORDED: "sales-to-finance:payment-recorded",
  SALES_SALE_CREATED: "sales-to-projects:sale-created",
  PROJECTS_EXPENSE_RECORDED: "projects-to-finance:expense-recorded",
  PROJECTS_PHASE_APPROVED: "projects-to-sales:phase-approved",
  SALES_UNIT_HANDOVER: "sales-to-manager:unit-handover",
} as const;

export type ContractId = (typeof CONTRACTS)[keyof typeof CONTRACTS];

/**
 * Metapodaci o jednom ugovoru — za Super Admin Integration panel.
 */
export interface ContractDescriptor {
  id: ContractId;
  description: string;
  from: string;
  to: string;
}

export const CONTRACT_CATALOG: ContractDescriptor[] = [
  {
    id: CONTRACTS.SALES_PAYMENT_RECORDED,
    description:
      "Nova uplata kupca → Finance dobija red u cash-flow-u (ACTUAL INFLOW).",
    from: "sales",
    to: "finance",
  },
  {
    id: CONTRACTS.SALES_SALE_CREATED,
    description:
      "Potvrđena prodaja → Projects beleži da je jedinica rezervisana/prodata (za participante i izveštaje).",
    from: "sales",
    to: "projects",
  },
  {
    id: CONTRACTS.PROJECTS_EXPENSE_RECORDED,
    description:
      "Nova stavka troška projekta → Finance dobija red u cash-flow-u (ACTUAL OUTFLOW) i ažurira plan vs actual.",
    from: "projects",
    to: "finance",
  },
  {
    id: CONTRACTS.PROJECTS_PHASE_APPROVED,
    description:
      "Odobrena faza projekta → Sales oslobada javnu prodaju jedinica te zgrade (ako je gated).",
    from: "projects",
    to: "sales",
  },
  {
    id: CONTRACTS.SALES_UNIT_HANDOVER,
    description:
      "Zatvorena prodaja + primopredaja → Manager dobija novog stanara/vlasnika na posebnom delu.",
    from: "sales",
    to: "manager",
  },
];
