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
    {
      id: "finance.categories",
      name: "Finansijske kategorije",
      description:
        "Per-organizaciji kategorije troškova i prihoda. Default se seeduje iz postojećeg ProjectExpenseCategory enum-a; operator može dodati sopstvene.",
      permissions: ["project.costs"],
      defaultEnabled: true,
    },
    {
      id: "finance.cost-centers",
      name: "Troškovni centri",
      description:
        "Grupisanje stavki po objektu, fazi ili departmanu. Potrebno za izveštaje po centru odgovornosti.",
      permissions: ["project.costs"],
      defaultEnabled: false,
    },
    {
      id: "finance.budgets",
      name: "Budžeti projekta",
      description:
        "Jedan ili više budžeta po projektu (rebalansi). Stavke budžeta po kategoriji, fazi i troškovnom centru. Aktivan je samo jedan.",
      permissions: ["project.costs"],
      defaultEnabled: false,
    },
    {
      id: "finance.outgoing-invoices",
      name: "Izlazni dokumenti",
      description:
        "Profakture i interni dokumenti koje tenant izdaje spoljnoj strani. NIJE fiskalna faktura — za zakonsku fakturu koristiti eksterni sistem.",
      permissions: ["project.costs"],
      defaultEnabled: false,
    },
    {
      id: "finance.obligations",
      name: "Obaveze (payables)",
      description:
        "Obaveze koje nisu vezane za konkretan ProjectExpense: operativni troškovi, kamate po kreditu, porezi.",
      permissions: ["project.costs"],
      defaultEnabled: false,
    },
    {
      id: "finance.receivables",
      name: "Potraživanja",
      description:
        "Očekivani prilivi van kupovine stana (subvencije, prodaja materijala). Status prati procenat naplate.",
      permissions: ["project.costs"],
      defaultEnabled: false,
    },
    {
      id: "finance.loans",
      name: "Krediti i hipoteke",
      description:
        "Evidencija kredita (BANK_LOAN/MORTGAGE/PRIVATE_LOAN/LEASING), uplata glavnice/kamate, preostalog duga po valuti.",
      permissions: ["project.costs"],
      defaultEnabled: false,
    },
    {
      id: "finance.cash-flow",
      name: "Cash flow sa odlivima",
      description:
        "Jedinstvena tabela planiranog/realizovanog priliva i odliva. Agregati se nikad ne sabiraju preko valuta.",
      permissions: ["project.costs"],
      defaultEnabled: false,
    },
    {
      id: "finance.plan-vs-actual",
      name: "Plan vs realizacija",
      description:
        "Poređenje budžetiranog iznosa i stvarnih troškova po projektu, fazi i kategoriji. Varijansa po valuti.",
      permissions: ["project.costs"],
      defaultEnabled: false,
    },
  ],
  navigation: [
    {
      key: "finance-budzeti",
      label: "Budžeti",
      href: "/finansije/budzeti",
      requiredPermission: "project.costs",
      group: "finance",
      icon: "pie-chart",
      order: 50,
    },
    {
      key: "finance-cashflow",
      label: "Cash flow",
      href: "/finansije/cash-flow",
      requiredPermission: "project.costs",
      group: "finance",
      icon: "trending-up",
      order: 51,
    },
    {
      key: "finance-krediti",
      label: "Krediti",
      href: "/finansije/krediti",
      requiredPermission: "project.costs",
      group: "finance",
      icon: "landmark",
      order: 52,
    },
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
