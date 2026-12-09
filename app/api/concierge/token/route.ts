import { NextResponse, type NextRequest } from "next/server";
import { checkBotId } from "botid/server";
import { SignJWT } from "jose";
import { authSecret } from "@/lib/secrets";
import { one } from "@/lib/db";
import { EVE_VISITOR_COOKIE, eveVisitorId } from "@/lib/concierge/popup-visitor";
import { CONCIERGE_TOKEN_AUDIENCE, CONCIERGE_TOKEN_ISSUER, CONCIERGE_TOKEN_TTL_SECONDS, EVE_POPUP_SURFACE, EVE_POPUP_TENANTS } from "@/lib/concierge/token";

// WALKTHROUGH: step 1 of the concierge handshake. The matching verifier is agent/channels/eve.ts.
/**
 * Mints the short-lived token the design studio uses to talk to the Eve agent. Humans only (BotID).
 * With `{ surface: "eve-popup", tenantId }` the token also carries signed `surface` and `tenant`
 * claims, which unlock Eve's action tools for that one business (agent/lib/popup.ts).
 */
export async function POST(req: NextRequest) {
  const verdict = await checkBotId();
  if (verdict.isBot) return NextResponse.json({ error: "Not available." }, { status: 403 });
  let key: Uint8Array;
  try {
    key = new TextEncoder().encode(authSecret());
  } catch {
    return NextResponse.json({ error: "Designer chat is offline." }, { status: 503 });
  }
  if (Number(req.headers.get("content-length") ?? 0) > 512) return NextResponse.json({ error: "That request is too large." }, { status: 413 });
  const body = (await req.json().catch(() => null)) as { surface?: unknown; tenantId?: unknown } | null;
  let claims: Record<string, string> = {};
  let subject = `studio:${crypto.randomUUID()}`;
  let visitorCookie: string | undefined;
  if (body?.surface === EVE_POPUP_SURFACE) {
    const tenantId = typeof body.tenantId === "string" ? body.tenantId : "";
    if (!EVE_POPUP_TENANTS.includes(tenantId)) return NextResponse.json({ error: "Eve isn't available here." }, { status: 404 });
    const live = await one("select 1 from site_versions where tenant_id = $1 and status = 'published' limit 1", [tenantId]);
    if (!live) return NextResponse.json({ error: "Eve isn't available here." }, { status: 404 });
    visitorCookie = req.cookies.get(EVE_VISITOR_COOKIE)?.value;
    if (!eveVisitorId(visitorCookie)) visitorCookie = crypto.randomUUID();
    const visitor = eveVisitorId(visitorCookie)!;
    subject = `popup:${tenantId}:${visitor}`;
    claims = { surface: EVE_POPUP_SURFACE, tenant: tenantId, visitor };
  }
  const token = await new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(CONCIERGE_TOKEN_ISSUER)
    .setAudience(CONCIERGE_TOKEN_AUDIENCE)
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime(`${CONCIERGE_TOKEN_TTL_SECONDS}s`)
    .sign(key);
  const response = NextResponse.json({ token, expiresIn: CONCIERGE_TOKEN_TTL_SECONDS }, { headers: { "Cache-Control": "no-store" } });
  if (visitorCookie) response.cookies.set(EVE_VISITOR_COOKIE, visitorCookie, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/api",
  });
  return response;
}
