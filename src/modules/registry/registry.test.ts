import { describe, expect, it } from "vitest";
import {
  getAllNavigation,
  getFeature,
  getFeaturesByPermission,
  getModule,
  getModules,
  getSharedPermissions,
  resolveModuleForApi,
  resolveModuleForPage,
  resolveModuleForPermission,
} from "@/modules/registry";
import { MODULE_IDS, type ModuleId } from "@/modules/types";

describe("module registry", () => {
  it("učitava svih pet modula iz manifesta", () => {
    const modules = getModules();
    const ids = modules.map((m) => m.id);
    expect(ids).toEqual(["core", "sales", "projects", "finance", "manager"]);
  });

  it("Core modul je obavezan i nije vidljiv u Module Switcher-u", () => {
    const core = getModule("core");
    expect(core.kind).toBe("core");
    expect(core.visibleInSwitcher).toBe(false);
  });

  it("svi komercijalni moduli su vidljivi u Module Switcher-u", () => {
    for (const id of MODULE_IDS) {
      const m = getModule(id as ModuleId);
      if (m.kind === "commercial") {
        expect(m.visibleInSwitcher, `${id} mora biti vidljiv`).toBe(true);
      }
    }
  });

  it("svaki feature ID je globalno jedinstven", () => {
    const seen = new Set<string>();
    for (const m of getModules()) {
      for (const f of m.features) {
        expect(seen.has(f.id), `Duplikat feature ID: ${f.id}`).toBe(false);
        seen.add(f.id);
      }
    }
  });

  it("getFeature vraća feature po ID-u", () => {
    const f = getFeature("sales.reservations");
    expect(f).toBeDefined();
    expect(f?.name).toBe("Rezervacije");
  });

  it("resolveModuleForPermission mapira permisije na module", () => {
    expect(resolveModuleForPermission("project.create")).toBe("sales");
    expect(resolveModuleForPermission("project.process")).toBe("projects");
    expect(resolveModuleForPermission("inventory.read")).toBe("sales");
    expect(resolveModuleForPermission("building.read")).toBe("manager");
    expect(resolveModuleForPermission("audit.read")).toBe("core");
    expect(resolveModuleForPermission("payment.read")).toBe("sales");
    expect(resolveModuleForPermission("platform.impersonate")).toBe("core");
    expect(resolveModuleForPermission("billing.read")).toBe("core");
  });

  it("getFeaturesByPermission podržava deljenje između modula", () => {
    const matches = getFeaturesByPermission("project.costs");
    const owners = [...new Set(matches.map((m) => m.moduleId))].sort();
    // project.costs je deljeno između Projects i Finance (više feature-a
    // sa iste permisije dolazi iz Faze 7).
    expect(owners).toEqual(["finance", "projects"]);
  });

  it("getSharedPermissions izveštava deljene permisije", () => {
    const shared = getSharedPermissions();
    expect(shared.has("project.costs")).toBe(true);
    const owners = shared.get("project.costs");
    expect(owners?.size).toBe(2);
  });

  it("resolveModuleForPage mapira URL u modul", () => {
    expect(resolveModuleForPage("/projekti")).toBe("sales");
    expect(resolveModuleForPage("/projekti/abc")).toBe("sales");
    expect(resolveModuleForPage("/kupci")).toBe("sales");
    expect(resolveModuleForPage("/zgrade")).toBe("manager");
    expect(resolveModuleForPage("/administracija")).toBe("core");
    expect(resolveModuleForPage("/finansije")).toBe("finance");
    expect(resolveModuleForPage("/ne-postoji")).toBeNull();
  });

  it("resolveModuleForApi mapira API prefikse", () => {
    expect(resolveModuleForApi("/api/v1/projects")).toBe("sales");
    expect(resolveModuleForApi("/api/v1/projects/123")).toBe("sales");
    expect(resolveModuleForApi("/api/v1/dues/charges")).toBe("manager");
    expect(resolveModuleForApi("/api/v1/health")).toBe("core");
    expect(resolveModuleForApi("/api/auth/session")).toBe("core");
  });

  it("getAllNavigation vraća sve stavke sa oznakom modula", () => {
    const items = getAllNavigation();
    const keys = items.map((i) => i.key);
    expect(keys).toContain("dashboard");
    expect(keys).toContain("projekti");
    expect(keys).toContain("zgrade");
    // Nijedna stavka ne sme biti bez moduleId
    for (const item of items) {
      expect(item.moduleId).toBeDefined();
    }
  });

  it("Manager modul se primenjuje samo na MANAGER organizacije", () => {
    const m = getModule("manager");
    expect(m.applicableTypes).toEqual(["MANAGER"]);
  });

  it("Core modul se primenjuje na sve tipove organizacija", () => {
    const m = getModule("core");
    expect(m.applicableTypes).toContain("INVESTOR");
    expect(m.applicableTypes).toContain("AGENCY");
    expect(m.applicableTypes).toContain("MANAGER");
  });
});
