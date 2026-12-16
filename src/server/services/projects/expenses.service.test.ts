import { beforeEach, describe, expect, it, vi } from "vitest";
import Decimal from "decimal.js";

const prismaMock = vi.hoisted(() => ({
  project: { findFirst: vi.fn() },
  projectStep: { findFirst: vi.fn() },
  projectParty: { findFirst: vi.fn() },
  projectExpense: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  projectExpensePayment: {
    findFirst: vi.fn(),
    create: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock("@/server/db/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/server/audit/audit", () => ({ recordAudit: vi.fn() }));

import {
  addExpensePayment,
  createProjectExpense,
  listProjectExpenses,
  summarizeProjectExpenses,
} from "./expenses.service";

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.project.findFirst.mockResolvedValue({ id: "p1" });
});

describe("createProjectExpense", () => {
  it("rejects negative amounts", async () => {
    await expect(
      createProjectExpense({
        organizationId: "org-1",
        actorUserId: "u1",
        projectId: "p1",
        description: "ugovor",
        grossAmount: -100,
      }),
    ).rejects.toThrow(/≥ 0/);
  });

  it("rejects an invalid currency", async () => {
    await expect(
      createProjectExpense({
        organizationId: "org-1",
        actorUserId: "u1",
        projectId: "p1",
        description: "ugovor",
        grossAmount: "100",
        currency: "€€€",
      }),
    ).rejects.toThrow(/Neispravna valuta/);
  });

  it("normalises currency to uppercase and defaults category to OTHER", async () => {
    prismaMock.projectExpense.create.mockResolvedValue({
      id: "e1",
      projectId: "p1",
      stepId: null,
      partyId: null,
      category: "OTHER",
      description: "ugovor",
      invoiceNumber: null,
      invoiceDate: null,
      dueDate: null,
      grossAmount: new Decimal("100.00"),
      currency: "EUR",
      notes: null,
      createdAt: new Date(),
      party: null,
      payments: [],
    });
    const out = await createProjectExpense({
      organizationId: "org-1",
      actorUserId: "u1",
      projectId: "p1",
      description: "ugovor",
      grossAmount: "100",
      currency: "eur",
    });
    expect(out.currency).toBe("EUR");
    expect(prismaMock.projectExpense.create.mock.calls[0]![0].data.currency).toBe("EUR");
    expect(prismaMock.projectExpense.create.mock.calls[0]![0].data.category).toBe("OTHER");
  });
});

describe("listProjectExpenses", () => {
  it("computes paid, remaining, fully-paid and overdue flags from payments", async () => {
    const now = new Date();
    prismaMock.projectExpense.findMany.mockResolvedValue([
      {
        id: "e1",
        projectId: "p1",
        stepId: null,
        partyId: null,
        category: "LAND",
        description: "zemljiste",
        invoiceNumber: null,
        invoiceDate: null,
        dueDate: new Date(now.getTime() - 86400000),
        grossAmount: new Decimal("1000.00"),
        currency: "EUR",
        notes: null,
        createdAt: now,
        party: { name: "Petar P." },
        payments: [
          {
            id: "pay-1",
            paidAt: new Date(now.getTime() - 86400000),
            amount: new Decimal("400.00"),
            currency: "EUR",
            method: "BANK",
            reference: null,
            notes: null,
            createdByUserId: "u1",
            createdAt: now,
          },
        ],
      },
    ]);
    const [row] = await listProjectExpenses({
      organizationId: "org-1",
      projectId: "p1",
    });
    expect(row!.paidAmount).toBe("400.00");
    expect(row!.remaining).toBe("600.00");
    expect(row!.isFullyPaid).toBe(false);
    expect(row!.isOverdue).toBe(true);
    expect(row!.partyName).toBe("Petar P.");
  });
});

describe("summarizeProjectExpenses", () => {
  it("groups totals by category and currency and sums grand totals per currency", async () => {
    prismaMock.projectExpense.findMany.mockResolvedValue([
      {
        id: "e1",
        projectId: "p1",
        stepId: null,
        partyId: null,
        category: "LAND",
        description: "x",
        invoiceNumber: null,
        invoiceDate: null,
        dueDate: null,
        grossAmount: new Decimal("100"),
        currency: "EUR",
        notes: null,
        createdAt: new Date(),
        party: null,
        payments: [
          {
            id: "p1",
            paidAt: new Date(),
            amount: new Decimal("100"),
            currency: "EUR",
            method: null,
            reference: null,
            notes: null,
            createdByUserId: null,
            createdAt: new Date(),
          },
        ],
      },
      {
        id: "e2",
        projectId: "p1",
        stepId: null,
        partyId: null,
        category: "CONSTRUCTION",
        description: "y",
        invoiceNumber: null,
        invoiceDate: null,
        dueDate: null,
        grossAmount: new Decimal("400"),
        currency: "EUR",
        notes: null,
        createdAt: new Date(),
        party: null,
        payments: [],
      },
      {
        id: "e3",
        projectId: "p1",
        stepId: null,
        partyId: null,
        category: "CONSTRUCTION",
        description: "z",
        invoiceNumber: null,
        invoiceDate: null,
        dueDate: null,
        grossAmount: new Decimal("120000"),
        currency: "RSD",
        notes: null,
        createdAt: new Date(),
        party: null,
        payments: [],
      },
    ]);
    const out = await summarizeProjectExpenses({
      organizationId: "org-1",
      projectId: "p1",
    });
    expect(out.byCategory).toHaveLength(3);
    const eur = out.grandTotals.find((row) => row.currency === "EUR")!;
    expect(eur.grossTotal).toBe("500.00");
    expect(eur.paidTotal).toBe("100.00");
    expect(eur.remainingTotal).toBe("400.00");
    const rsd = out.grandTotals.find((row) => row.currency === "RSD")!;
    expect(rsd.grossTotal).toBe("120000.00");
  });
});

describe("addExpensePayment", () => {
  it("rejects zero or negative payment amounts", async () => {
    prismaMock.projectExpense.findFirst.mockResolvedValue({
      id: "e1",
      projectId: "p1",
      stepId: null,
      partyId: null,
      category: "OTHER",
      description: "x",
      invoiceNumber: null,
      invoiceDate: null,
      dueDate: null,
      grossAmount: new Decimal("100"),
      currency: "EUR",
      notes: null,
      createdAt: new Date(),
      party: null,
      payments: [],
    });
    await expect(
      addExpensePayment({
        organizationId: "org-1",
        actorUserId: "u1",
        expenseId: "e1",
        paidAt: "2026-01-01",
        amount: "0",
      }),
    ).rejects.toThrow(/veći od 0/);
  });
});
