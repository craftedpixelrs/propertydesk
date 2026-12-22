/**
 * Sales modul — prodajni tok investitora i agencijski partnerski kanal.
 *
 * Pokriva:
 *   - projekat kao osnovni objekat prodaje (objekti, ulazi, spratovi,
 *     jedinice, cene, statusi) — sve sem toka projekta koji drži Projects modul
 *   - evidenciju kupaca (CRM) i aktivnosti
 *   - zahteve za rezervaciju, rezervacije, prodaje, planove otplate, uplate
 *   - agencijski portal (registracija kupaca, zaštita, provizije)
 *   - javne stranice (mikrosajt projekta, rezervacioni link kupca)
 *   - handover ka upravniku (`project.handover_manager`)
 *
 * Napomena: Sales i Projects dele model `Project` ali vlasništvo polja je
 * razdvojeno (vidi `docs/DATA_OWNERSHIP.md`). Deaktivacija Sales modula
 * ne briše projekte; samo blokira pristup prodajnim stranicama.
 */
import { defineModule } from "@/modules/registry/define";

export default defineModule({
  id: "sales",
  name: "Prodaja",
  description:
    "Prodajni tok investitora: projekti, inventar jedinica, kupci, rezervacije, prodaje, planovi otplate, uplate, provizije, agencijski portal i javni mikrosajt.",
  kind: "commercial",
  applicableTypes: ["INVESTOR", "AGENCY"],
  visibleInSwitcher: true,
  icon: "trending-up",
  badgeColor: "emerald",
  routePrefixes: [
    "/projekti",
    "/jedinice",
    "/kupci",
    "/rezervacije",
    "/prodaje",
    "/uplate",
    "/agencije",
    "/provizije",
    "/ponude",
    "/zahtevi",
  ],
  apiPrefixes: [
    "/api/v1/projects",
    "/api/v1/units",
    "/api/v1/buyers",
    "/api/v1/reservations",
    "/api/v1/sales",
    "/api/v1/payments",
    "/api/v1/agencies",
    "/api/v1/commissions",
    "/api/v1/reservation-requests",
  ],
  features: [
    {
      id: "sales.projects",
      name: "Projekti (prodajni pogled)",
      description:
        "Kreiranje projekta, osnovni podaci, zgrade, ulazi, spratovi — sve što je potrebno da bi se jedinice prodavale.",
      permissions: [
        "project.create",
        "project.read",
        "project.update",
        "project.delete",
        "project.archive",
      ],
      defaultEnabled: true,
    },
    {
      id: "sales.handover-to-manager",
      name: "Predaja projekta upravniku",
      description:
        "Investitor pokreće predaju zgrade MANAGER organizaciji. Zahteva Manager tenant na drugom kraju.",
      permissions: ["project.handover_manager"],
      defaultEnabled: true,
      tags: ["cross-module"],
    },
    {
      id: "sales.inventory",
      name: "Inventar jedinica",
      description:
        "Jedinice, cene, statusi, istorijat promena, uvoz/izvoz, bulk operacije.",
      permissions: [
        "inventory.read",
        "inventory.manage",
        "inventory.price",
        "inventory.status",
        "inventory.reopen_sold",
        "inventory.import",
        "inventory.export",
        "inventory.bulk",
      ],
      defaultEnabled: true,
    },
    {
      id: "sales.leads",
      name: "Kupci i CRM",
      description:
        "Evidencija kupaca, interesovanja, aktivnosti, zadaci vezani za kupce.",
      permissions: ["lead.read", "lead.manage", "buyer.anonymize"],
      defaultEnabled: true,
    },
    {
      id: "sales.reservations",
      name: "Rezervacije",
      description:
        "Kreiranje, odobravanje i otkazivanje rezervacija, upravljanje istekom.",
      permissions: [
        "reservation.read",
        "reservation.create",
        "reservation.approve",
        "reservation.cancel",
      ],
      defaultEnabled: true,
    },
    {
      id: "sales.reservations-public",
      name: "Javni zahtev za rezervaciju",
      description:
        "Javna stranica `/p/r/<kod>` gde zainteresovani kupac popunjava zahtev za rezervaciju jedinice.",
      permissions: [],
      defaultEnabled: true,
      tags: ["public"],
    },
    {
      id: "sales.deals",
      name: "Prodaje i dosijei",
      description:
        "Konverzija rezervacije u prodaju, dokumentacija, primopredaja, link za kupca, poravnanje.",
      permissions: [
        "sale.read",
        "sale.manage",
        "sale.dossier",
        "sale.handover",
        "sale.buyer_link",
        "sale.settlement",
      ],
      defaultEnabled: true,
    },
    {
      id: "sales.payments",
      name: "Uplate (rate otplate)",
      description:
        "Evidencija uplata po planovima otplate, deo prodajnog toka.",
      permissions: ["payment.read", "payment.manage"],
      defaultEnabled: true,
    },
    {
      id: "sales.agencies",
      name: "Agencijski partnerski kanal",
      description:
        "Agencije koje prodaju investitorske jedinice: registracija kupaca, zaštita, dozvoljene jedinice, obračun provizije.",
      permissions: [
        "agency.read",
        "agency.manage",
        "agency.customer:register",
      ],
      defaultEnabled: true,
    },
    {
      id: "sales.commissions",
      name: "Provizije",
      description:
        "Obračun i izvodi provizija agencijama. Izvod se može poslati PDF-om.",
      permissions: [
        "commission.read",
        "commission.manage",
        "commission.statement",
      ],
      defaultEnabled: true,
    },
    {
      id: "sales.public-microsite",
      name: "Javni mikrosajt projekta",
      description:
        "Share link projekta koji otvara javnu landing stranicu za kupce (`/p/projekat/<slug>`).",
      permissions: [],
      defaultEnabled: true,
      tags: ["public"],
    },
    {
      id: "sales.buyer-share-link",
      name: "Javni link za kupca",
      description:
        "Share link kupca (`/p/kupac/<token>`) sa pregledom njegovih jedinica i uplata.",
      permissions: [],
      defaultEnabled: true,
      tags: ["public"],
    },
  ],
  navigation: [
    {
      key: "projekti",
      label: "Projekti",
      href: "/projekti",
      requiredPermission: "project.read",
      group: "sales",
      icon: "building",
      order: 10,
    },
    {
      key: "jedinice",
      label: "Jedinice",
      href: "/jedinice",
      requiredPermission: "inventory.read",
      group: "sales",
      icon: "layers",
      order: 11,
    },
    {
      key: "kupci",
      label: "Kupci",
      href: "/kupci",
      requiredPermission: "lead.read",
      group: "sales",
      icon: "users",
      order: 12,
    },
    {
      key: "rezervacije",
      label: "Rezervacije",
      href: "/rezervacije",
      requiredPermission: "reservation.read",
      group: "sales",
      icon: "bookmark",
      order: 13,
    },
    {
      key: "prodaje",
      label: "Prodaje",
      href: "/prodaje",
      requiredPermission: "sale.read",
      group: "sales",
      icon: "handshake",
      order: 14,
    },
    {
      key: "uplate",
      label: "Uplate",
      href: "/uplate",
      requiredPermission: "payment.read",
      group: "sales",
      icon: "wallet",
      order: 15,
    },
    {
      key: "agencije",
      label: "Agencije",
      href: "/agencije",
      requiredPermission: "agency.read",
      group: "sales",
      icon: "network",
      order: 16,
    },
    {
      key: "provizije",
      label: "Provizije",
      href: "/provizije",
      requiredPermission: "commission.read",
      group: "sales",
      icon: "percent",
      order: 17,
    },
  ],
  jobs: [
    {
      name: "expire-reservations",
      reason: "Ističe rezervacije sa prošlim `expiresAt` i oslobađa jedinicu.",
    },
    {
      name: "expire-reservation-requests",
      reason: "Ističe javne zahteve za rezervaciju kojima je prošao rok.",
    },
    {
      name: "expire-buyer-protection",
      reason: "Ističe agencijske zaštite kupaca.",
    },
    {
      name: "mark-installments-overdue",
      reason: "Prelazi rate otplate sa prošlim rokom u OVERDUE.",
    },
    {
      name: "due-soon-notifications",
      reason: "Obaveštava o ratama koje dospevaju u 7 dana i zaštitama.",
    },
  ],
  contracts: [
    {
      from: "sales",
      to: "finance",
      contract: "sales-to-finance:payments",
      required: false,
    },
    {
      from: "sales",
      to: "projects",
      contract: "sales-to-projects:credit-clauses",
      required: false,
    },
    {
      from: "sales",
      to: "manager",
      contract: "sales-to-manager:handover-requests",
      required: false,
    },
  ],
});
