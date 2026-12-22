import { describe, expect, test } from "vitest";

import {
  getPlanFeatureValue,
  getPlanLimit,
  planHasFeature,
} from "./plan-features";

function buildPlan(overrides: Record<string, unknown> = {}): never {
  // Test koristi delimični objekat — `planHasFeature` ne dira kolone
  // koje ne čita.
  return {
    maxActiveProjects: null,
    maxUnits: null,
    maxMembers: null,
    maxAgencyConnections: null,
    maxManagedBuildings: null,
    maxManagedUnits: null,
    features: {},
    ...overrides,
  } as never;
}

describe("planHasFeature", () => {
  test("vraća false za null plan", () => {
    expect(planHasFeature(null, "whiteLabel")).toBe(false);
  });

  test("vraća true kad je feature eksplicitno true", () => {
    expect(
      planHasFeature(buildPlan({ features: { whiteLabel: true } }), "whiteLabel"),
    ).toBe(true);
  });

  test("vraća false kad feature nedostaje", () => {
    expect(planHasFeature(buildPlan({ features: {} }), "whiteLabel")).toBe(false);
  });

  test("tretira pozitivan broj kao true", () => {
    expect(
      planHasFeature(
        buildPlan({ features: { auditLogRetentionYears: 7 } }),
        "auditLogRetentionYears",
      ),
    ).toBe(true);
  });

  test("ne baca za pokvaren features oblik", () => {
    expect(
      planHasFeature(buildPlan({ features: "junk" as unknown as object }), "whiteLabel"),
    ).toBe(false);
  });
});

describe("getPlanLimit", () => {
  test("daje prednost prvorazrednoj koloni nad features.limits", () => {
    expect(
      getPlanLimit(
        buildPlan({
          maxActiveProjects: 5,
          features: { limits: { projects: 999 } },
        }),
        "projects",
      ),
    ).toBe(5);
  });

  test("pada na features.limits kad kolona nije postavljena", () => {
    expect(
      getPlanLimit(
        buildPlan({ features: { limits: { projects: 42 } } }),
        "projects",
      ),
    ).toBe(42);
  });

  test("podržava proizvoljne ključeve za modulske limite (npr. budgets)", () => {
    expect(
      getPlanLimit(buildPlan({ features: { limits: { budgets: 3 } } }), "budgets"),
    ).toBe(3);
  });

  test("vraća null za null plan", () => {
    expect(getPlanLimit(null, "projects")).toBe(null);
  });

  test("ignoriše negativne i ne-brojeve", () => {
    expect(
      getPlanLimit(
        buildPlan({ features: { limits: { projects: -1 } } }),
        "projects",
      ),
    ).toBe(null);
  });

  test("parsira numerički string", () => {
    expect(
      getPlanLimit(
        buildPlan({ features: { limits: { budgets: "10" } } }),
        "budgets",
      ),
    ).toBe(10);
  });
});

describe("getPlanFeatureValue", () => {
  test("vraća null kad ne postoji", () => {
    expect(getPlanFeatureValue(buildPlan(), "whiteLabel")).toBe(null);
  });

  test("vraća primitivnu vrednost", () => {
    expect(
      getPlanFeatureValue(
        buildPlan({ features: { auditLogRetentionYears: 7 } }),
        "auditLogRetentionYears",
      ),
    ).toBe(7);
  });
});
