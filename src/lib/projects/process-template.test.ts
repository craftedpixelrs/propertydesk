import { describe, expect, it } from "vitest";

import {
  PROJECT_STEP_TEMPLATE,
  computeProjectProgress,
  computeStepStatus,
  flattenTemplate,
  isTemplateStepKey,
} from "./process-template";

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
