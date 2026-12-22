import { beforeEach, describe, expect, test, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  cashflowEntry: {
    groupBy: vi.fn(),
    create: vi.fn(),
  },
}));

vi.mock("@/server/db/prisma", () => ({ prisma: prismaMock }));

import { summarizeCashflow } from "./cashflow.service";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("summarizeCashflow", () => {
  test("grupiše po valuti i ne sabira različite valute", async () => {
    prismaMock.cashflowEntry.groupBy.mockResolvedValueOnce([
      { currency: "EUR", kind: "ACTUAL", direction: "INFLOW", _sum: { amount: "100.00" } },
      { currency: "EUR", kind: "ACTUAL", direction: "OUTFLOW", _sum: { amount: "30.00" } },
      { currency: "RSD", kind: "ACTUAL", direction: "INFLOW", _sum: { amount: "5000.00" } },
      { currency: "RSD", kind: "PLAN", direction: "OUTFLOW", _sum: { amount: "2000.00" } },
    ]);

    const result = await summarizeCashflow({ organizationId: "org1" });

    expect(result).toHaveLength(2);
    const eur = result.find((r) => r.currency === "EUR");
    const rsd = result.find((r) => r.currency === "RSD");

    expect(eur).toMatchObject({
      currency: "EUR",
      actualInflow: "100.00",
      actualOutflow: "30.00",
      net: "70.00",
    });
    expect(rsd).toMatchObject({
      currency: "RSD",
      actualInflow: "5000.00",
      planOutflow: "2000.00",
      net: "5000.00",
    });
  });

  test("prazna agregacija vraća prazan niz", async () => {
    prismaMock.cashflowEntry.groupBy.mockResolvedValueOnce([]);
    const result = await summarizeCashflow({ organizationId: "org1" });
    expect(result).toEqual([]);
  });

  test("propagira filter po projektu i opsegu", async () => {
    prismaMock.cashflowEntry.groupBy.mockResolvedValueOnce([]);
    const from = new Date("2027-01-01");
    const to = new Date("2027-12-31");
    await summarizeCashflow({
      organizationId: "org1",
      projectId: "p1",
      from,
      to,
    });
    expect(prismaMock.cashflowEntry.groupBy).toHaveBeenCalledWith({
      by: ["currency", "kind", "direction"],
      where: {
        organizationId: "org1",
        projectId: "p1",
        occurredAt: { gte: from, lte: to },
      },
      _sum: { amount: true },
    });
  });
});
