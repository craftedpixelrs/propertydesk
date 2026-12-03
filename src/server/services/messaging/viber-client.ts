import "server-only";

import { normalizeViberPhone } from "@/lib/messaging/payment-notice";

/**
 * Viber Business single-text call as published by Route Mobile
 * (RML Connect), a Viber Business Messages provider.
 *
 * POST {base}/vbs/api/v2/send
 * Authorization: Bearer {token issued for that account}
 * { phone, text, message_type: "text", method: "one_way" }
 *
 * `one_way` is a service notice: the buyer is not opened into a chat
 * reply. The sender the buyer sees is the business account behind the
 * token, not a PropertyDesk number.
 *
 * Host stays fixed so an investor token is never posted to an address
 * they did not get from this provider.
 */
export const VIBER_API_ORIGIN = "https://apis.rmlconnect.net";

export interface ViberSendResult {
  providerMessageId: string | null;
}

export async function sendViberBusinessText(input: {
  token: string;
  phone: string;
  text: string;
}): Promise<ViberSendResult> {
  const phone = normalizeViberPhone(input.phone);
  if (!phone) {
    throw new Error("Broj nije u međunarodnom obliku.");
  }
  const token = input.token.trim();
  if (!token) throw new Error("Token Viber naloga nije unet.");

  let response: Response;
  try {
    response = await fetch(new URL("/vbs/api/v2/send", VIBER_API_ORIGIN), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        phone,
        text: input.text,
        message_type: "text",
        method: "one_way",
      }),
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new Error("Viber servis nije odgovorio.");
  }

  const body = await readJson(response);
  const requestId = stringField(body, "request_id");
  if (response.status === 202 || (response.ok && stringField(body, "status") === "success")) {
    return { providerMessageId: requestId };
  }
  const detail = stringField(body, "message") ?? stringField(body, "status");
  throw new Error(
    detail ? `Viber nije prihvatio poruku (${clip(detail)}).` : "Viber nije prihvatio poruku.",
  );
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function stringField(body: unknown, key: string): string | null {
  if (!body || typeof body !== "object") return null;
  const value = (body as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function clip(value: string): string {
  return value.replace(/\s+/g, " ").slice(0, 180);
}
