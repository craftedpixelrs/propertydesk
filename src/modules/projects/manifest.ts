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
