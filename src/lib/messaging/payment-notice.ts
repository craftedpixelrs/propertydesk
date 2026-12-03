/** Plain-text payment receipt shared by email and Viber. No I/O. */

const METHOD_LABEL: Record<string, string> = {
  BANK_TRANSFER: "Uplata na račun",
  CASH: "Gotovina",
  CARD: "Kartica",
  LOAN: "Kredit",
  COMPENSATION: "Kompenzacija",
  OTHER: "Ostalo",
};

export function paymentMethodSr(method: string): string {
  return METHOD_LABEL[method] ?? method;
}

export function formatNoticeDay(date: Date): string {
  return new Intl.DateTimeFormat("sr-Latn-RS", {
    timeZone: "Europe/Belgrade",
    day: "numeric",
    month: "numeric",
    year: "numeric",
  }).format(date);
}

/**
 * International form for a Viber Business recipient.
 * A leading 0 is read as a Serbian national number.
 */
export function normalizeViberPhone(input: string | null | undefined): string | null {
  const raw = input?.trim() ?? "";
  if (!raw) return null;
  let digits = raw.replace(/[^\d+]/g, "");
  if (digits.startsWith("00")) digits = `+${digits.slice(2)}`;
  if (digits.startsWith("0") && !digits.startsWith("+")) digits = `+381${digits.slice(1)}`;
  if (!digits.startsWith("+")) digits = `+${digits}`;
  if (!/^\+[1-9]\d{7,14}$/.test(digits)) return null;
  return digits;
}

export interface PaymentNoticeFacts {
  reversed: boolean;
  unitCode: string;
  projectName: string;
  amount: string;
  currency: string;
  paidOn: string;
  methodLabel: string;
  referenceNumber?: string | null;
  installmentLabel: string;
  contracted: string;
  paid: string;
  remaining: string;
  reason?: string | null;
  portalUrl?: string | null;
}

export function paymentNoticeLines(facts: PaymentNoticeFacts): string[] {
  const lines = [
    `Jedinica: ${facts.unitCode} (${facts.projectName})`,
    `Iznos: ${facts.amount} ${facts.currency}`,
    `Datum uplate: ${facts.paidOn}`,
    `Način: ${facts.methodLabel}`,
  ];
  if (facts.referenceNumber?.trim()) {
    lines.push(`Poziv na broj: ${facts.referenceNumber.trim()}`);
  }
  lines.push(`Rata: ${facts.installmentLabel}`);
  lines.push(`Ugovorena cena: ${facts.contracted} ${facts.currency}`);
  lines.push(`Uplaćeno: ${facts.paid} ${facts.currency}`);
  lines.push(`Ostatak: ${facts.remaining} ${facts.currency}`);
  if (facts.reversed && facts.reason?.trim()) {
    lines.push(`Razlog: ${facts.reason.trim()}`);
  }
  if (facts.portalUrl) {
    lines.push(`Stanje kupovine: ${facts.portalUrl}`);
  }
  return lines;
}

export function viberNoticeText(intro: string, lines: string[], extra?: string | null): string {
  const parts = [intro, "", ...lines];
  const note = extra?.trim();
  if (note) parts.push("", note);
  const text = parts.join("\n");
  return text.length <= 1000 ? text : `${text.slice(0, 999)}…`;
}
