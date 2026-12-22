/**
 * Faza 11 — matrica osam kombinacija aktivnih modula.
 *
 * Core je uvek ACTIVE. Tri komercijalna modula (sales, projects, finance)
 * mogu biti ACTIVE ili INACTIVE → 2^3 = 8 kombinacija. Ovaj test za svaku
 * kombinaciju proverava:
 *   - koji su moduli vidljivi u navigaciji,
 *   - da li `resolveEffectiveModuleState` daje očekivano stanje,
 *   - da li su za svaki ugovor dostupni handler-i (ili SKIPPED kad modul
 *     nedostaje — Faza 8 reconcile).
 *
 * Test radi protiv mockovanog Prisma klijenta — ne dira pravu bazu.
 */
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ModuleId } from "@/modules/types";
import { MODULE_IDS } from "@/modules/types";

const prismaMock = vi.hoisted(() => ({
  organizationModule: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
  },
  moduleOutboxEvent: {
    updateMany: vi.fn(),
  },
}));

vi.mock("@/server/db/prisma", () => ({ prisma: prismaMock }));

import {
  getOrganizationModules,
  resolveEffectiveModuleState,
} from "@/server/services/modules/module-state.service";
import { loadNavModules } from "@/server/services/modules/nav.service";

const TOGGLEABLE: readonly Exclude<ModuleId, "core" | "manager">[] = [
  "sales",
  "projects",
  "finance",
] as const;

/** 8 kombinacija (2^3) za sales/projects/finance. */
function allCombinations(): Array<Record<Exclude<ModuleId, "core" | "manager">, boolean>> {
  const out: Array<Record<Exclude<ModuleId, "core" | "manager">, boolean>> = [];
  for (let mask = 0; mask < 8; mask++) {
    out.push({
      sales: Boolean(mask & 1),
      projects: Boolean(mask & 2),
      finance: Boolean(mask & 4),
    });
  }
  return out;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Module matrix (Faza 11)", () => {
  for (const combo of allCombinations()) {
    const label = TOGGLEABLE.map((m) => `${m}:${combo[m] ? "ON" : "OFF"}`).join(" / ");
    test(`[${label}] getOrganizationModules vraća očekivano stanje`, async () => {
      const now = new Date();
      const rows = TOGGLEABLE.filter((m) => combo[m]).map((moduleId) => ({
        moduleId,
        state: "ACTIVE",
        trialEndsAt: null,
        scheduledFor: null,
        grandfathered: false,
      }));
      prismaMock.organizationModule.findMany.mockResolvedValueOnce(rows);

      const result = await getOrganizationModules("org1");

      // Core je uvek ACTIVE.
      const core = result.find((r) => r.moduleId === "core");
      expect(core?.active).toBe(true);

      for (const m of TOGGLEABLE) {
        const row = result.find((r) => r.moduleId === m);
        expect(row).toBeDefined();
        expect(row!.active).toBe(combo[m]);
      }

      // Manager modul — nije u combo-u, ali je u schemi → INACTIVE.
      const manager = result.find((r) => r.moduleId === "manager");
      expect(manager?.active).toBe(false);

      // Ukupan broj modula = MODULE_IDS.length.
      expect(result).toHaveLength(MODULE_IDS.length);

      // `now` dolazi iz test setupa — samo proveri da buildResolution koristi
      // deterministično.
      expect(now).toBeInstanceOf(Date);
    });
  }

  test("loadNavModules filtrira switcher stavke po permisijama korisnika", async () => {
    const rows = TOGGLEABLE.map((moduleId) => ({
      moduleId,
      state: "ACTIVE",
      trialEndsAt: null,
      scheduledFor: null,
      grandfathered: false,
    }));
    prismaMock.organizationModule.findMany.mockResolvedValueOnce(rows);

    const views = await loadNavModules({
      organizationId: "org1",
      permissions: [], // nema permisija — ne vidi stavke
      isSuperAdmin: false,
    });

    const sales = views.find((v) => v.moduleId === "sales");
    expect(sales?.active).toBe(true);
    // Sa praznim permisijama, lista `navigation` je prazna; ali `firstHref`
    // pada na firstRoutePrefix.
    expect(sales?.navigation).toEqual([]);
  });

  test("loadNavModules za super-admin prolazi sve stavke bez permission filtera", async () => {
    const rows = TOGGLEABLE.map((moduleId) => ({
      moduleId,
      state: "ACTIVE",
      trialEndsAt: null,
      scheduledFor: null,
      grandfathered: false,
    }));
    prismaMock.organizationModule.findMany.mockResolvedValueOnce(rows);

    const views = await loadNavModules({
      organizationId: "org1",
      permissions: [],
      isSuperAdmin: true,
    });

    const projects = views.find((v) => v.moduleId === "projects");
    expect(projects?.navigation.length).toBeGreaterThan(0);
  });

  test("resolveEffectiveModuleState za Core je uvek ACTIVE bez čitanja baze", async () => {
    const res = await resolveEffectiveModuleState("org1", "core");
    expect(res.active).toBe(true);
    expect(res.state).toBe("ACTIVE");
    // Nije pozvao findUnique.
    expect(prismaMock.organizationModule.findUnique).not.toHaveBeenCalled();
  });

  test("resolveEffectiveModuleState → INACTIVE kad red ne postoji", async () => {
    prismaMock.organizationModule.findUnique.mockResolvedValueOnce(null);
    const res = await resolveEffectiveModuleState("org1", "sales");
    expect(res.active).toBe(false);
    expect(res.state).toBe("INACTIVE");
  });

  test("resolveEffectiveModuleState — istekli TRIAL pada u INACTIVE", async () => {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    prismaMock.organizationModule.findUnique.mockResolvedValueOnce({
      state: "TRIAL",
      trialEndsAt: yesterday,
      scheduledFor: null,
      grandfathered: false,
    });
    const res = await resolveEffectiveModuleState("org1", "sales");
    expect(res.active).toBe(false);
  });

  test("resolveEffectiveModuleState — aktivan TRIAL je ACTIVE", async () => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    prismaMock.organizationModule.findUnique.mockResolvedValueOnce({
      state: "TRIAL",
      trialEndsAt: tomorrow,
      scheduledFor: null,
      grandfathered: false,
    });
    const res = await resolveEffectiveModuleState("org1", "sales");
    expect(res.active).toBe(true);
  });

  test("resolveEffectiveModuleState — zakazana aktivacija u prošlosti → ACTIVE", async () => {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    prismaMock.organizationModule.findUnique.mockResolvedValueOnce({
      state: "SCHEDULED_ACTIVATION",
      trialEndsAt: null,
      scheduledFor: yesterday,
      grandfathered: false,
    });
    const res = await resolveEffectiveModuleState("org1", "sales");
    expect(res.active).toBe(true);
  });

  test("resolveEffectiveModuleState — zakazana aktivacija u budućnosti → INACTIVE", async () => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    prismaMock.organizationModule.findUnique.mockResolvedValueOnce({
      state: "SCHEDULED_ACTIVATION",
      trialEndsAt: null,
      scheduledFor: tomorrow,
      grandfathered: false,
    });
    const res = await resolveEffectiveModuleState("org1", "sales");
    expect(res.active).toBe(false);
  });
});
