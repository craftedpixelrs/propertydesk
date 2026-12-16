/**
 * Tok projekta — standardni spisak koraka od kupovine lokacije do
 * klauzula kupcima (Faza 1).
 *
 * Koraci su čisti podaci: stabilne šifre i opcioni podkoraci. Ni
 * jedno polje ovde ne podrazumeva status, rok ili odgovornu osobu —
 * sve to se unosi po projektu. Prevodi (naziv i opis) žive u
 * `src/lib/i18n/namespaces/process.ts` pod istim šiframa, pa je
 * šablon samo slovenački. `templateKey` ide i u bazu, tako da se
 * koraci identifikuju čak i ako se jezik promeni.
 *
 * Spisak sledi redosled koji je investitor dao (18 koraka) plus
 * `works` (izvođenje radova) između `permit-report` i `sales`, koji
 * je potreban da bi "80% završenosti" imalo gde da se upiše.
 */

export type ProjectStepTemplate = {
  /** Stabilna šifra; ide u `ProjectStep.templateKey`. */
  key: string;
  /** Podkoraci. Prazno znači da korak ima sopstveni status. */
  children?: ProjectStepTemplate[];
  /**
   * Stavke spiska dokumenata koje se automatski dodaju pri kreiranju
   * koraka. Operator može dodati još stavki ili označiti postojeće
   * kao "nije potrebno".
   */
  items?: string[];
  /**
   * Korak je vezan za konkretnu zgradu u projektu (opcioni filter).
   * Trenutno koristi samo UI kao preporuka — ne menja ponašanje.
   */
  perBuilding?: boolean;
};

/**
 * Pažljivo: redosled i šifre su deo javnog ugovora između šablona i
 * baze. Ne menjati `key` postojećeg koraka — doda se nov korak sa
 * novom šifrom i nastavi se dalje. Staru šifru nikad ne reciklirati.
 */
export const PROJECT_STEP_TEMPLATE: ProjectStepTemplate[] = [
  {
    key: "land",
    children: [
      { key: "land.contracts" },
      { key: "land.payments" },
      { key: "land.mortgages" },
      { key: "land.taxes" },
      { key: "land.utilities-off" },
    ],
  },
  { key: "location-conditions", items: ["location-conditions.decision"] },
  { key: "pgd" },
  { key: "building-permit", items: ["building-permit.decision"] },
  { key: "pzi" },
  {
    key: "permit-report",
    children: [
      { key: "permit-report.insurance" },
      { key: "permit-report.contractors" },
      { key: "permit-report.site-utilities" },
      { key: "permit-report.road-occupation" },
      { key: "permit-report.supervision" },
    ],
  },
  { key: "works" },
  {
    key: "sales",
    children: [
      { key: "sales.commercial-plans" },
      { key: "sales.website" },
      { key: "sales.marketing" },
      { key: "sales.pre-contracts" },
    ],
  },
  { key: "address-parcels" },
  {
    key: "utilities",
    children: [
      { key: "utilities.eps" },
      { key: "utilities.gas" },
      { key: "utilities.water" },
      { key: "utilities.heating" },
    ],
  },
  { key: "etaziranje", items: ["etaziranje.elaborate"] },
  { key: "credit-docs" },
  { key: "energy-certificate", items: ["energy-certificate.document"] },
  { key: "final-contracts" },
  { key: "technical-acceptance", items: ["technical-acceptance.minutes"] },
  { key: "manager-contract" },
  { key: "handover-minutes" },
  { key: "use-permit", items: ["use-permit.decision"] },
  { key: "clauses" },
];

/** Flatten template to a parent/child pair list, preserving order. */
export function flattenTemplate(
  template: ProjectStepTemplate[] = PROJECT_STEP_TEMPLATE,
): { key: string; parentKey: string | null; items: string[] }[] {
  const out: { key: string; parentKey: string | null; items: string[] }[] = [];
  for (const node of template) {
    out.push({ key: node.key, parentKey: null, items: node.items ?? [] });
    for (const child of node.children ?? []) {
      out.push({ key: child.key, parentKey: node.key, items: child.items ?? [] });
    }
  }
  return out;
}

/** `true` ako šablon ima korak sa tom šifrom (top-level ili podkorak). */
export function isTemplateStepKey(key: string): boolean {
  return flattenTemplate().some((row) => row.key === key);
}

// ----------------------------------------------------------------------------
// Računanje statusa koraka sa podkoracima
// ----------------------------------------------------------------------------

export type ProjectStepStatus = "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED" | "NOT_APPLICABLE";

/**
 * Status koraka sa decom se ne čuva, već se računa. Pravilo je stroga
 * inkluzija:
 *
 *  - prazno (bez podkoraka) → padni nazad na uneti `fallback` status
 *  - svi `NOT_APPLICABLE` → `NOT_APPLICABLE`
 *  - svi `COMPLETED` ili `NOT_APPLICABLE` → `COMPLETED`
 *  - bar jedan `IN_PROGRESS`, `COMPLETED` ili `NOT_APPLICABLE` → `IN_PROGRESS`
 *  - svi `NOT_STARTED` → `NOT_STARTED`
 *
 * `fallback` je status iz baze (`ProjectStep.status`), koji koristimo
 * kada korak uopšte nema podkoraka (list leaf).
 */
export function computeStepStatus(
  children: readonly ProjectStepStatus[],
  fallback: ProjectStepStatus = "NOT_STARTED",
): ProjectStepStatus {
  if (children.length === 0) return fallback;

  const allNA = children.every((s) => s === "NOT_APPLICABLE");
  if (allNA) return "NOT_APPLICABLE";

  const completedOrNA = children.every((s) => s === "COMPLETED" || s === "NOT_APPLICABLE");
  if (completedOrNA) return "COMPLETED";

  const allNotStarted = children.every((s) => s === "NOT_STARTED");
  if (allNotStarted) return "NOT_STARTED";

  return "IN_PROGRESS";
}

/**
 * Napredak projekta (`0..1`) kao procenat završenih top-level koraka
 * koji nisu `NOT_APPLICABLE`. Prazan projekat vraća 0.
 */
export function computeProjectProgress(topLevel: readonly { status: ProjectStepStatus }[]): number {
  const active = topLevel.filter((s) => s.status !== "NOT_APPLICABLE");
  if (active.length === 0) return 0;
  const done = active.filter((s) => s.status === "COMPLETED").length;
  return done / active.length;
}
