/**
 * Manager modul — upravnici zgrada (building managers).
 *
 * Postojeći modul koji je implementiran kroz Fazu 11 pre modularizacije.
 * Registruje se bez izmene ponašanja. Modul je aktivan samo za
 * organizacije tipa MANAGER.
 *
 * Pokriva:
 *   - zgrade, posebne delove, vlasnike, stanare
 *   - zaduženja (dues), tarife, uplate, otpise
 *   - uvoz bankovnih izvoda i matching uplata
 *   - prijavu kvarova i rad sa izvođačima
 *   - skupštine i glasanja
 *   - obaveštenja stanarima
 *   - magic link stanarski portal
 *
 * Deaktivacija Manager modula nije praksa — ako MANAGER tenant nema modul,
 * nema ništa od tog posla. Modul se može SUSPEND-ovati zbog billing-a.
 */
import { defineModule } from "@/modules/registry/define";

export default defineModule({
  id: "manager",
  name: "Upravnik zgrada",
  description:
    "Modul za upravnike zgrada: zgrade, posebni delovi, vlasnici i stanari, zaduženja i uplate, uvoz izvoda, kvarovi, skupštine, obaveštenja, stanarski portal.",
  kind: "commercial",
  applicableTypes: ["MANAGER"],
  visibleInSwitcher: true,
  icon: "building-2",
  badgeColor: "cyan",
  routePrefixes: [
    "/zgrade",
    "/stanari",
    "/zaduzenja",
    "/kvarovi",
    "/skupstine",
    "/obavestenja",
    "/stanar",
  ],
  apiPrefixes: [
    "/api/v1/buildings",
    "/api/v1/managed-units",
    "/api/v1/dues",
    "/api/v1/tickets",
    "/api/v1/assemblies",
    "/api/v1/notices",
    "/api/v1/residents",
  ],
  features: [
    {
      id: "manager.buildings",
      name: "Zgrade i posebni delovi",
      description:
        "Kreiranje zgrade, uvoz posebnih delova (XLSX), evidencija vlasnika i stanara, prihvatanje predaje zgrade od investitora.",
      permissions: [
        "building.read",
        "building.manage",
        "building.import",
        "building.handover",
      ],
      defaultEnabled: true,
    },
    {
      id: "manager.dues",
      name: "Zaduženja i uplate",
      description:
        "Tarife po fondu, mesečno generisanje zaduženja, evidencija uplata, opomene, otpis duga.",
      permissions: [
        "dues.read",
        "dues.tariff.manage",
        "dues.generate",
        "dues.payment.record",
        "dues.payment.reverse",
        "dues.bankstatement.import",
        "dues.invoice.send",
        "dues.reminder.send",
        "dues.writeoff",
      ],
      defaultEnabled: true,
    },
    {
      id: "manager.tickets",
      name: "Kvarovi i izvođači",
      description:
        "Prijava kvarova, dodela izvođača, status, slike, zatvaranje sa knjižnim fondom.",
      permissions: ["ticket.read", "ticket.manage", "ticket.close"],
      defaultEnabled: true,
    },
    {
      id: "manager.assemblies",
      name: "Skupštine i glasanje",
      description:
        "Kreiranje skupštine, dnevni red, glasanje, zapisnik PDF.",
      permissions: [
        "assembly.read",
        "assembly.manage",
        "assembly.vote.cast",
        "assembly.minutes.generate",
      ],
      defaultEnabled: true,
    },
    {
      id: "manager.notices",
      name: "Obaveštenja stanarima",
      description:
        "Kreiranje i objavljivanje obaveštenja za zgradu.",
      permissions: ["notice.read", "notice.manage"],
      defaultEnabled: true,
    },
    {
      id: "manager.residents",
      name: "Stanarski portal (magic link)",
      description:
        "Slanje/opoziv magic linka za stanare da se prijave i vide svoj saldo i obaveštenja.",
      permissions: ["resident.read", "resident.manage"],
      defaultEnabled: true,
    },
  ],
  navigation: [
    {
      key: "zgrade",
      label: "Zgrade",
      href: "/zgrade",
      requiredPermission: "building.read",
      group: "manager",
      icon: "building-2",
      order: 30,
    },
    {
      key: "zaduzenja",
      label: "Zaduženja",
      href: "/zaduzenja",
      requiredPermission: "dues.read",
      group: "manager",
      icon: "receipt-text",
      order: 31,
    },
    {
      key: "kvarovi",
      label: "Kvarovi",
      href: "/kvarovi",
      requiredPermission: "ticket.read",
      group: "manager",
      icon: "wrench",
      order: 32,
    },
    {
      key: "skupstine",
      label: "Skupštine",
      href: "/skupstine",
      requiredPermission: "assembly.read",
      group: "manager",
      icon: "users-round",
      order: 33,
    },
    {
      key: "obavestenja",
      label: "Obaveštenja",
      href: "/obavestenja",
      requiredPermission: "notice.read",
      group: "manager",
      icon: "megaphone",
      order: 34,
    },
    {
      key: "stanari",
      label: "Stanari",
      href: "/stanari",
      requiredPermission: "resident.read",
      group: "manager",
      icon: "user-check",
      order: 35,
    },
  ],
  jobs: [
    {
      name: "manager-generate-dues",
      reason:
        "Prvog u mesecu generiše zaduženja (zajedničku taksu) za aktivne zgrade.",
    },
  ],
});
