import { NextResponse } from "next/server";
import { checkBotId } from "botid/server";
import { SignJWT } from "jose";
import { authSecret } from "@/lib/secrets";
import { CONCIERGE_TOKEN_AUDIENCE, CONCIERGE_TOKEN_ISSUER, CONCIERGE_TOKEN_TTL_SECONDS } from "@/lib/concierge/token";

// WALKTHROUGH: step 1 of the concierge handshake. The matching verifier is agent/channels/eve.ts.
/** Mints the short-lived token the design studio uses to talk to the Eve agent. Humans only (BotID). */
export async function POST() {
  const verdict = await checkBotId();
  if (verdict.isBot) return NextResponse.json({ error: "Not available." }, { status: 403 });
  let key: Uint8Array;
  try {
    key = new TextEncoder().encode(authSecret());
  } catch {
    return NextResponse.json({ error: "Designer chat is offline." }, { status: 503 });
  }
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(CONCIERGE_TOKEN_ISSUER)
    .setAudience(CONCIERGE_TOKEN_AUDIENCE)
    .setSubject(`studio:${crypto.randomUUID()}`)
    .setIssuedAt()
    .setExpirationTime(`${CONCIERGE_TOKEN_TTL_SECONDS}s`)
    .sign(key);
  return NextResponse.json({ token, expiresIn: CONCIERGE_TOKEN_TTL_SECONDS }, { headers: { "Cache-Control": "no-store" } });
}
