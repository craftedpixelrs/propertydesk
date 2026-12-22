/**
 * Projects modul — tok projekta, knjiga troškova, zemljište i hipoteke.
 *
 * Pokriva:
 *   - tok projekta (koraci, podkoraci, faze, odobravanja vlasnika)
 *   - knjigu troškova projekta (stavke, uplate izvođačima, strane)
 *   - zemljišne parcele, prodavce zemljišta, hipoteke
 *
 * Napomena: pripada i investitoru i agenciji? NE. Agencije uglavnom ne
 * vode projekat; modul je aktivan za INVESTOR tenante. Za agencije se
 * može uključiti (posebno kod agencija koje i grade), ali default je off.
 *
 * Deaktivacija Projects modula ne briše projekte ni tok — samo skriva
 * stranice toka. Faze već odobrene ostaju odobrene. Troškovi koji su
 * uneti ostaju u bazi. Po reaktivaciji — sve se vraća.
 */
import { defineModule } from "@/modules/registry/define";

export default defineModule({
  id: "projects",
  name: "Projekti (tok)",
  description:
    "Vođenje toka projekta investitora: koraci, podkoraci, pet faza sa odobrenjem vlasnika, knjiga troškova, zemljišne parcele, hipoteke.",
  kind: "commercial",
  applicableTypes: ["INVESTOR"],
  visibleInSwitcher: true,
  icon: "workflow",
  badgeColor: "indigo",
  routePrefixes: [
    "/projekti",
    "/zemljista",
  ],
  apiPrefixes: [
    "/api/v1/project-process",
    "/api/v1/project-costs",
    "/api/v1/project-parties",
    "/api/v1/project-parcels",
    "/api/v1/land-deals",
  ],
  features: [
    {
      id: "projects.process",
      name: "Tok projekta (koraci i podkoraci)",
      description:
        "Devetnaest koraka u pet faza od kupovine lokacije do klauzula kupcima. Rukovodilac projekta vodi tok.",
      permissions: ["project.process"],
      defaultEnabled: true,
    },
    {
      id: "projects.phase-approval",
      name: "Odobravanje faza projekta",
      description:
        "Vlasnik / administrator potvrđuje završenu fazu. Rukovodilac projekta može da pošalje fazu na potvrdu.",
      permissions: ["project.phase_submit", "project.phase_approve"],
      defaultEnabled: true,
    },
    {
      id: "projects.costs",
      name: "Knjiga troškova projekta",
      description:
        "Evidencija troškova po projektu i fazi, rad sa dobavljačima/izvođačima, uplate ka njima.",
      permissions: ["project.costs"],
      defaultEnabled: true,
      tags: ["shared-with-finance"],
    },
    {
      id: "projects.templates",
      name: "Šabloni projekta",
      description:
        "Konfigurabilni šabloni toka (sistemski + per-org klonovi). Omogućavaju da organizacija prilagodi faze, korake i stavke.",
      permissions: ["project.read"],
      defaultEnabled: true,
    },
    {
      id: "projects.dependencies",
      name: "Zavisnosti između koraka",
      description:
        "Veze FINISH_TO_START, START_TO_START, FINISH_TO_FINISH i START_TO_FINISH sa kašnjenjem u danima. Automatska detekcija ciklusa.",
      permissions: ["project.process"],
      defaultEnabled: false,
    },
    {
      id: "projects.participants",
      name: "Učesnici projekta",
      description:
        "Role na projektu (OWNER/MANAGER/CONTRACTOR/...) sa linkom na internog korisnika ili spoljnu stranu.",
      permissions: ["project.read"],
      defaultEnabled: true,
    },
    {
      id: "projects.custom-fields",
      name: "Prilagođena polja projekta",
      description:
        "Org-level definicije polja (TEXT, NUMBER, DATE, BOOLEAN, SELECT, URL) sa vrednostima po projektu.",
      permissions: ["project.update"],
      defaultEnabled: false,
    },
    {
      id: "projects.defects",
      name: "Nedostaci (punch list)",
      description:
        "Evidencija nedostataka sa severity (LOW/MEDIUM/HIGH/CRITICAL) i statusima OPEN → IN_PROGRESS → RESOLVED/CLOSED.",
      permissions: ["project.update"],
      defaultEnabled: true,
    },
    {
      id: "projects.automations",
      name: "Automatizacije",
      description:
        "Pravila koja se okidaju na promene stanja koraka/faza. Izvršavanje preko outbox-a u Fazi 8.",
      permissions: ["project.update"],
      defaultEnabled: false,
    },
    {
      id: "projects.document-versions",
      name: "Verzije dokumenata",
      description:
        "Append-only istorija verzija po dokumentu — svaki novi upload čuva stari sadržaj.",
      permissions: ["project.read"],
      defaultEnabled: true,
    },
    {
      id: "projects.timeline",
      name: "Timeline / Gantt",
      description:
        "Hronološki prikaz koraka sa zavisnostima. Grafička Gantt vizualizacija dolazi u Fazi 10.",
      permissions: ["project.read"],
      defaultEnabled: true,
    },
  ],
  navigation: [
    {
      key: "projekti-tok",
      label: "Tok projekta",
      href: "/projekti?tab=tok",
      requiredPermission: "project.process",
      group: "projects",
      icon: "workflow",
      order: 20,
    },
    {
      key: "troskovi",
      label: "Troškovi",
      href: "/projekti?tab=troskovi",
      requiredPermission: "project.costs",
      group: "projects",
      icon: "receipt",
      order: 21,
    },
    {
      key: "projekti-sabloni",
      label: "Šabloni projekta",
      href: "/projekti/sabloni",
      requiredPermission: "project.read",
      group: "projects",
      icon: "layout-template",
      order: 22,
    },
  ],
  jobs: [
    {
      name: "project-deadline-reminders",
      reason:
        "Pravi zadatke za rokove iz toka projekta i istek dozvola. Idempotentan.",
    },
  ],
  dependsOn: ["sales"],
  contracts: [
    {
      from: "projects",
      to: "finance",
      contract: "projects-to-finance:budget-and-expenses",
      required: false,
    },
  ],
});
