import { describe, expect, it } from "vitest";

import {
  normalizeViberPhone,
  paymentNoticeLines,
  viberNoticeText,
} from "./payment-notice";

describe("payment notice text", () => {
  it("normalizes a Serbian mobile number", () => {
    expect(normalizeViberPhone("064 123 4567")).toBe("+381641234567");
    expect(normalizeViberPhone("+381641234567")).toBe("+381641234567");
    expect(normalizeViberPhone("nije broj")).toBeNull();
  });

  it("includes the booking figures and skips an empty reference", () => {
    const lines = paymentNoticeLines({
      reversed: false,
      unitCode: "A-12",
      projectName: "Lamela",
      amount: "1000.00",
      currency: "EUR",
      paidOn: "3. 12. 2026.",
      methodLabel: "Uplata na račun",
      referenceNumber: "  ",
      installmentLabel: "Nije vezana za ratu",
      contracted: "50000.00",
      paid: "1000.00",
      remaining: "49000.00",
      portalUrl: null,
    });
    expect(lines.some((line) => line.startsWith("Poziv na broj"))).toBe(false);
    expect(lines).toContain("Ostatak: 49000.00 EUR");
    expect(lines).toContain("Rata: Nije vezana za ratu");
  });

  it("keeps a Viber message inside 1000 characters", () => {
    const text = viberNoticeText("Uplata", ["x".repeat(1200)], null);
    expect(text.length).toBe(1000);
    expect(text.endsWith("…")).toBe(true);
  });
});
