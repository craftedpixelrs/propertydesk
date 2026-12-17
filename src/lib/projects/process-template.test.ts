import { describe, expect, it } from "vitest";

import {
  PROJECT_PHASE_TEMPLATE,
  PROJECT_STEP_TEMPLATE,
  computeProjectProgress,
  computeStepStatus,
  currentPhaseKey,
  flattenTemplate,
  isPhaseEditable,
  isPhaseLocked,
  isTemplateStepKey,
  phaseKeyForStepTemplateKey,
  phaseOrder,
} from "./process-template";
import type { ProjectPhaseKey, ProjectPhaseState } from "./process-template";

describe("project process template", () => {
  it("contains the 18 top-level steps from the specification plus works", () => {
    const topLevelKeys = PROJECT_STEP_TEMPLATE.map((s) => s.key);
    expect(topLevelKeys).toEqual([
      "land",
      "location-conditions",
      "pgd",
      "building-permit",
      "pzi",
      "permit-report",
      "works",
      "sales",
      "address-parcels",
      "utilities",
      "etaziranje",
      "credit-docs",
      "energy-certificate",
      "final-contracts",
      "technical-acceptance",
      "manager-contract",
      "handover-minutes",
      "use-permit",
      "clauses",
    ]);
  });

  it("land step has the five substeps from the specification", () => {
    const land = PROJECT_STEP_TEMPLATE.find((s) => s.key === "land");
    expect(land?.children?.map((c) => c.key)).toEqual([
      "land.contracts",
      "land.payments",
      "land.mortgages",
      "land.taxes",
      "land.utilities-off",
    ]);
  });

  it("utilities step covers EPS, gas, water and heating", () => {
    const utilities = PROJECT_STEP_TEMPLATE.find((s) => s.key === "utilities");
    expect(utilities?.children?.map((c) => c.key)).toEqual([
      "utilities.eps",
      "utilities.gas",
      "utilities.water",
      "utilities.heating",
    ]);
  });

  it("flattens with parent links preserved", () => {
    const flat = flattenTemplate();
    const landRow = flat.find((r) => r.key === "land");
    const landContracts = flat.find((r) => r.key === "land.contracts");
    expect(landRow?.parentKey).toBeNull();
    expect(landContracts?.parentKey).toBe("land");
  });

  it("knows which keys are template keys", () => {
    expect(isTemplateStepKey("land")).toBe(true);
    expect(isTemplateStepKey("land.contracts")).toBe(true);
    expect(isTemplateStepKey("made-up")).toBe(false);
  });

  it("every template step has a unique key", () => {
    const keys = flattenTemplate().map((r) => r.key);
    const unique = new Set(keys);
    expect(unique.size).toBe(keys.length);
  });
});

describe("computeStepStatus", () => {
  it("uses the leaf status when there are no children", () => {
    expect(computeStepStatus([], "IN_PROGRESS")).toBe("IN_PROGRESS");
    expect(computeStepStatus([])).toBe("NOT_STARTED");
  });

  it("returns NOT_APPLICABLE when every child is NOT_APPLICABLE", () => {
    expect(computeStepStatus(["NOT_APPLICABLE", "NOT_APPLICABLE"] as const)).toBe("NOT_APPLICABLE");
  });

  it("returns COMPLETED when every child is completed or not applicable", () => {
    expect(computeStepStatus(["COMPLETED", "NOT_APPLICABLE", "COMPLETED"] as const)).toBe(
      "COMPLETED",
    );
  });

  it("returns NOT_STARTED when every child is not started", () => {
    expect(computeStepStatus(["NOT_STARTED", "NOT_STARTED"] as const)).toBe("NOT_STARTED");
  });

  it("returns IN_PROGRESS when children are mixed", () => {
    expect(computeStepStatus(["NOT_STARTED", "COMPLETED"] as const)).toBe("IN_PROGRESS");
    expect(computeStepStatus(["IN_PROGRESS", "NOT_STARTED"] as const)).toBe("IN_PROGRESS");
  });
});

describe("computeProjectProgress", () => {
  it("returns 0 for an empty list", () => {
    expect(computeProjectProgress([])).toBe(0);
  });

  it("ignores NOT_APPLICABLE steps in the denominator", () => {
    expect(
      computeProjectProgress([
        { status: "COMPLETED" },
        { status: "COMPLETED" },
        { status: "NOT_APPLICABLE" },
      ]),
    ).toBe(1);
  });

  it("reports partial progress", () => {
    expect(
      computeProjectProgress([
        { status: "COMPLETED" },
        { status: "IN_PROGRESS" },
        { status: "NOT_STARTED" },
        { status: "NOT_STARTED" },
      ]),
    ).toBeCloseTo(0.25);
  });

  it("returns 0 when every active step is NOT_APPLICABLE", () => {
    expect(
      computeProjectProgress([{ status: "NOT_APPLICABLE" }, { status: "NOT_APPLICABLE" }]),
    ).toBe(0);
  });
});

describe("project phases template", () => {
  it("has 5 phases in order", () => {
    expect(PROJECT_PHASE_TEMPLATE.map((p) => p.key)).toEqual([
      "phase-1",
      "phase-2",
      "phase-3",
      "phase-4",
      "phase-5",
    ]);
    expect(PROJECT_PHASE_TEMPLATE.map((p) => p.order)).toEqual([1, 2, 3, 4, 5]);
  });

  it("every top-level step ends up in exactly one phase", () => {
    const seen = new Set<string>();
    for (const step of PROJECT_STEP_TEMPLATE) {
      const key = phaseKeyForStepTemplateKey(step.key);
      expect(PROJECT_PHASE_TEMPLATE.some((p) => p.key === key)).toBe(true);
      seen.add(step.key);
    }
    // Svaki top-level key je obrađen
    expect(seen.size).toBe(PROJECT_STEP_TEMPLATE.length);
  });

  it("resolves sub-step template keys to parent's phase", () => {
    expect(phaseKeyForStepTemplateKey("land.contracts")).toBe("phase-1");
    expect(phaseKeyForStepTemplateKey("utilities.eps")).toBe("phase-3");
  });

  it("unknown keys fall into phase-3 (fallback)", () => {
    expect(phaseKeyForStepTemplateKey(null)).toBe("phase-3");
    expect(phaseKeyForStepTemplateKey("outer-space")).toBe("phase-3");
  });

  it("phase-1 is never locked, later phases need APPROVED ancestors", () => {
    const empty = new Map<ProjectPhaseKey, ProjectPhaseState>();
    expect(isPhaseLocked("phase-1", empty)).toBe(false);
    expect(isPhaseLocked("phase-2", empty)).toBe(true);
    const approved = new Map<ProjectPhaseKey, ProjectPhaseState>([["phase-1", "APPROVED"]]);
    expect(isPhaseLocked("phase-2", approved)).toBe(false);
    expect(isPhaseLocked("phase-3", approved)).toBe(true);
  });

  it("isPhaseEditable requires unlocked + OPEN", () => {
    const states = new Map<ProjectPhaseKey, ProjectPhaseState>([
      ["phase-1", "APPROVED"],
      ["phase-2", "SUBMITTED"],
    ]);
    expect(isPhaseEditable("phase-1", states)).toBe(false); // APPROVED
    expect(isPhaseEditable("phase-2", states)).toBe(false); // SUBMITTED
    expect(isPhaseEditable("phase-3", states)).toBe(false); // zaključana
  });

  it("currentPhaseKey vraća prvu neodobrenu, ili poslednju kad su sve odobrene", () => {
    expect(currentPhaseKey(new Map())).toBe("phase-1");
    expect(
      currentPhaseKey(
        new Map<ProjectPhaseKey, ProjectPhaseState>([
          ["phase-1", "APPROVED"],
          ["phase-2", "APPROVED"],
        ]),
      ),
    ).toBe("phase-3");
    expect(
      currentPhaseKey(
        new Map<ProjectPhaseKey, ProjectPhaseState>([
          ["phase-1", "APPROVED"],
          ["phase-2", "APPROVED"],
          ["phase-3", "APPROVED"],
          ["phase-4", "APPROVED"],
          ["phase-5", "APPROVED"],
        ]),
      ),
    ).toBe("phase-5");
  });

  it("phaseOrder mapira šifru u redni broj", () => {
    expect(phaseOrder("phase-1")).toBe(1);
    expect(phaseOrder("phase-5")).toBe(5);
  });
});
