/**
 * @swagger
 * /api/webhooks/viber:
 *   post:
 *     tags: [webhooks]
 *     summary: Viber delivery report
 *     description: |
 *       **Auth:** `javno — token organizacije u upitu`
 *     responses:
 *       "200":
 *         description: Accepted or ignored
 *       "401":
 *         description: Token does not match the organization that sent the message
 */
import { NextResponse, type NextRequest } from "next/server";

import { applyViberDelivery } from "@/server/services/messaging/viber-settings.service";
import { logger } from "@/server/logger";

export const dynamic = "force-dynamic";

/**
 * Delivery report for a Viber Business message.
 * The provider is configured with the URL shown in organization settings,
 * which already carries the per-organization token.
 */
export async function POST(req: NextRequest) {
  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const requestId = typeof record.request_id === "string" ? record.request_id : null;
  const messageStatus =
    typeof record.message_status === "string" ? record.message_status : null;
  const token =
    req.nextUrl.searchParams.get("token") ?? req.headers.get("x-propertydesk-viber-token");
  try {
    const outcome = await applyViberDelivery({ token, requestId, messageStatus });
    if (outcome === "rejected") {
      return NextResponse.json({ ok: false }, { status: 401 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    logger.error("viber.webhook_failed", { error: (err as Error)?.message });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
