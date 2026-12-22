/**
 * Finance modul — budžeti, planirani/stvarni troškovi, obaveze, krediti,
 * cash flow, izlazne fakture tenanta.
 *
 * NAPOMENA: ovo NIJE fiskalno računovodstvo, ne zamenjuje knjigovodstveni
 * paket. UI eksplicitno obeležava "Finance modul nije fiskalni
 * računovodstveni sistem." Finance služi za internu finansijsku sliku
 * (planirano vs stvarno), ne za predaju eRačuna ili bilansa.
 *
 * Faza 2: modul se registruje sa osnovnim feature-ima koji već imaju
 * permisije u sistemu (`project.costs` deljeno sa Projects modulom —
 * tenant koji koristi Finance i Projects ne vidi duple stavke, oba modula
 * referenciraju istu knjigu troškova sa različitim pogledom).
 * Nove permisije (`finance.budget.*`, `finance.invoice.*`, itd.) dodaju
 * se u Fazi 7, zajedno sa novim tabelama.
 *
 * Deaktivacija Finance modula ne briše podatke — samo skriva budžete,
 * izveštaje i izlazne fakture. Troškovi upisani kroz Projects ostaju.
 * Po reaktivaciji, Reconcile posao popunjava Finance-sided indekse.
 */
import { defineModule } from "@/modules/registry/define";

export default defineModule({
  id: "finance",
  name: "Finansije",
  description:
    "Interni finansijski sloj tenant-a: budžeti, kategorije i troškovni centri, planirani vs stvarni troškovi, obaveze i potraživanja, krediti, cash flow sa odlivima, izlazne fakture (ne-fiskalne). Nije zamena za računovodstveni sistem.",
  kind: "commercial",
  applicableTypes: ["INVESTOR"],
  visibleInSwitcher: true,
  icon: "wallet",
  badgeColor: "amber",
  routePrefixes: [
    "/finansije",
    "/budzeti",
    "/krediti",
    "/izvestaji",
    "/cash-flow",
  ],
  apiPrefixes: [
    "/api/v1/finance",
    "/api/v1/budgets",
    "/api/v1/loans",
    "/api/v1/cash-flow",
  ],
  features: [
    {
      id: "finance.cost-book-viewer",
      name: "Pregled knjige troškova (finansijski ugao)",
      description:
        "Čita knjigu troškova projekta kao finansijski izvor. Dok je Projects modul aktivan, troškovi se unose kroz Projects; Finance ih prikazuje po kategoriji / troškovnom centru / periodu.",
      permissions: ["project.costs"],
      defaultEnabled: true,
      tags: ["shared-with-projects"],
    },
    // Faza 7 proširuje ovaj modul novim feature-ima i permisijama:
    //   - finance.budgets
    //   - finance.categories
    //   - finance.cost-centers
    //   - finance.outgoing-invoices
    //   - finance.obligations
    //   - finance.loans
    //   - finance.cash-flow
    //   - finance.plan-vs-actual
    //   - finance.pl
  ],
  navigation: [
    // Navigacija će se materijalizovati u Fazi 7, ali ostavljamo
    // placeholder "Finansije" koji pokazuje kuda će sadržaj ići.
  ],
  dependsOn: ["sales", "projects"],
  contracts: [
    {
      from: "finance",
      to: "sales",
      contract: "finance-from-sales:payments-and-receivables",
      required: false,
    },
    {
      from: "finance",
      to: "projects",
      contract: "finance-from-projects:budget-and-expenses",
      required: false,
    },
  ],
});
