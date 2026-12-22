import "server-only";

import { prisma } from "@/server/db/prisma";
import type { ModuleId } from "@/modules/types";
import {
  getModule,
  getModules,
  getSharedPermissions,
} from "@/modules/registry";

/**
 * Impact preview — šta će se dogoditi kad se modul aktivira ili
 * deaktivira za jednu organizaciju. Super Admin UI prikazuje korisniku
 * ovu listu pre nego što potvrdi akciju.
 *
 * Fokus je na informaciju, NE na blokiranju. Deaktivacija nikad ne briše
 * podatke (po `docs/DATA_OWNERSHIP.md`); preview samo opisuje šta će se
 * sakriti ili pauzirati.
 */

export interface ImpactItem {
  /** Kratak naziv na srpskom. */
  title: string;
  /** Sekundarni opis. */
  description?: string;
  /** Approximatan broj redova koji će postati "zaključani/sakriveni". */
  recordCount?: number;
}

export interface DeactivationImpactPreview {
  moduleId: ModuleId;
  moduleName: string;
  /**
   * Da li se može deaktivirati. Core = `false`. Modul sa aktivnim
   * grandfathered flag-om — `true` (operater može eksplicitno).
   */
  canDeactivate: boolean;
  /** Funkcije koje će nestati iz navigacije. */
  hiddenFeatures: ImpactItem[];
  /** Integracije koje će se pauzirati. */
  pausedIntegrations: ImpactItem[];
  /** Zadaci koji će prestati da se izvršavaju. */
  pausedJobs: ImpactItem[];
  /** Podaci koji ostaju u bazi (deaktivacija nije brisanje). */
  preservedData: ImpactItem[];
  /** Deljene stavke koje OSTAJU dostupne jer drugi modul ih čita. */
  stillAccessibleViaOtherModules: ImpactItem[];
  /** Zavisnosti (moduli koji zahtevaju ovaj modul). */
  dependents: ModuleId[];
}

export interface ActivationImpactPreview {
  moduleId: ModuleId;
  moduleName: string;
  /** Feature-i koji će biti dostupni posle aktivacije. */
  unlockedFeatures: ImpactItem[];
  /** Jobs koji će početi da se izvršavaju. */
  jobsToRun: ImpactItem[];
  /** Zavisnosti koje moraju biti ispunjene (drugi moduli ACTIVE). */
  missingDependencies: ModuleId[];
  /** Primenljivost na tip organizacije. */
  applicableToType: boolean;
}

/**
 * Napravi impact preview za deaktivaciju.
 */
export async function previewModuleDeactivation(
  organizationId: string,
  moduleId: ModuleId,
): Promise<DeactivationImpactPreview> {
  const manifest = getModule(moduleId);
  if (moduleId === "core") {
    return {
      moduleId,
      moduleName: manifest.name,
      canDeactivate: false,
      hiddenFeatures: [],
      pausedIntegrations: [],
      pausedJobs: [],
      preservedData: [],
      stillAccessibleViaOtherModules: [],
      dependents: [],
    };
  }

  const hidden: ImpactItem[] = manifest.features.map((f) => ({
    title: f.name,
    description: f.description,
  }));

  const pausedIntegrations: ImpactItem[] = (manifest.contracts ?? [])
    .filter((c) => c.from === moduleId)
    .map((c) => ({
      title: c.contract,
      description: `Prestaje slanje ka modulu "${c.to}".`,
    }));

  const pausedJobs: ImpactItem[] = (manifest.jobs ?? []).map((j) => ({
    title: j.name,
    description: j.reason,
  }));

  // Preserved data — konzervativne procene po modulu (count query).
  const preservedData: ImpactItem[] = await collectPreservedCounts(
    organizationId,
    moduleId,
  );

  // Za svaku permisiju feature-a, proveri da li je i drugi modul čita.
  const shared = getSharedPermissions();
  const stillAccessible: ImpactItem[] = [];
  for (const feature of manifest.features) {
    for (const permission of feature.permissions) {
      const owners = shared.get(permission);
      if (owners && owners.size > 1) {
        for (const otherModuleId of owners) {
          if (otherModuleId === moduleId) continue;
          const other = getModule(otherModuleId);
          stillAccessible.push({
            title: `${feature.name} (preko modula ${other.name})`,
            description: `Funkcija deli ovu permisiju sa drugim modulom.`,
          });
        }
      }
    }
  }

  // Dependents — ko zahteva ovaj modul.
  const dependents: ModuleId[] = [];
  for (const m of getAllModulesExcept(moduleId)) {
    if ((m.dependsOn ?? []).includes(moduleId)) {
      dependents.push(m.id);
    }
  }

  return {
    moduleId,
    moduleName: manifest.name,
    canDeactivate: true,
    hiddenFeatures: hidden,
    pausedIntegrations,
    pausedJobs,
    preservedData,
    stillAccessibleViaOtherModules: stillAccessible,
    dependents,
  };
}

/**
 * Napravi impact preview za aktivaciju.
 */
export async function previewModuleActivation(
  organizationId: string,
  moduleId: ModuleId,
): Promise<ActivationImpactPreview> {
  const manifest = getModule(moduleId);
  const unlocked: ImpactItem[] = manifest.features.map((f) => ({
    title: f.name,
    description: f.description,
  }));
  const jobsToRun: ImpactItem[] = (manifest.jobs ?? []).map((j) => ({
    title: j.name,
    description: j.reason,
  }));

  // Missing dependencies.
  const missing: ModuleId[] = [];
  for (const dep of manifest.dependsOn ?? []) {
    const row = await prisma.organizationModule.findUnique({
      where: { organizationId_moduleId: { organizationId, moduleId: dep } },
      select: { state: true },
    });
    const active =
      row?.state === "ACTIVE" || row?.state === "TRIAL" || dep === "core";
    if (!active) missing.push(dep);
  }

  // Applicable to type?
  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { profile: { select: { type: true } } },
  });
  const type = org?.profile?.type ?? null;
  const applicable = !manifest.applicableTypes || (type ? manifest.applicableTypes.includes(type) : false);

  return {
    moduleId,
    moduleName: manifest.name,
    unlockedFeatures: unlocked,
    jobsToRun,
    missingDependencies: missing,
    applicableToType: applicable,
  };
}

function getAllModulesExcept(moduleId: ModuleId) {
  return getModules().filter((m) => m.id !== moduleId);
}

/**
 * Broji redove koji ostaju u bazi posle deaktivacije. Po modulu — tabele
 * koje su u skladu sa `docs/DATA_OWNERSHIP.md`. Svaki count query je
 * limited by organizationId.
 */
async function collectPreservedCounts(
  organizationId: string,
  moduleId: ModuleId,
): Promise<ImpactItem[]> {
  const items: ImpactItem[] = [];
  switch (moduleId) {
    case "sales": {
      const [projects, buyers, reservations, sales, payments] = await Promise.all([
        prisma.project.count({ where: { organizationId } }),
        prisma.buyer.count({ where: { organizationId } }),
        prisma.reservation.count({ where: { organizationId } }),
        prisma.sale.count({ where: { organizationId } }),
        prisma.payment.count({ where: { organizationId } }),
      ]);
      items.push({ title: "Projekti", recordCount: projects });
      items.push({ title: "Kupci", recordCount: buyers });
      items.push({ title: "Rezervacije", recordCount: reservations });
      items.push({ title: "Prodaje", recordCount: sales });
      items.push({ title: "Uplate", recordCount: payments });
      break;
    }
    case "projects": {
      const [steps, expenses, parties] = await Promise.all([
        prisma.projectStep.count({ where: { organizationId } }),
        prisma.projectExpense.count({ where: { organizationId } }),
        prisma.projectParty.count({ where: { organizationId } }),
      ]);
      items.push({ title: "Koraci toka projekta", recordCount: steps });
      items.push({ title: "Stavke knjige troškova", recordCount: expenses });
      items.push({ title: "Izvođači i dobavljači", recordCount: parties });
      break;
    }
    case "finance": {
      const [expenses] = await Promise.all([
        prisma.projectExpense.count({ where: { organizationId } }),
      ]);
      items.push({
        title: "Stavke knjige troškova",
        description: "Deli se sa Projects modulom.",
        recordCount: expenses,
      });
      break;
    }
    case "manager": {
      const [buildings, units, charges, tickets] = await Promise.all([
        prisma.managedBuilding.count({ where: { organizationId } }),
        prisma.managedUnit.count({ where: { organizationId } }),
        prisma.duesCharge.count({ where: { organizationId } }),
        prisma.maintenanceTicket.count({ where: { organizationId } }),
      ]);
      items.push({ title: "Zgrade", recordCount: buildings });
      items.push({ title: "Posebni delovi", recordCount: units });
      items.push({ title: "Zaduženja", recordCount: charges });
      items.push({ title: "Prijave kvarova", recordCount: tickets });
      break;
    }
    default:
      break;
  }
  return items;
}
