// WALKTHROUGH: the front door to the agent. The studio page is public, so a
// browser can't hold a long-lived secret. Flow: page POSTs /api/concierge/token
// (BotID-checked) -> gets a 15 min HS256 JWT -> sends it as a Bearer token on
// every Eve request -> studioToken below verifies it with the same AUTH_SECRET.
import { eveChannel } from "eve/channels/eve";
import { extractBearerToken, localDev, verifyJwtHmac, vercelOidc, withAuthChallenges, type AuthFn } from "eve/channels/auth";
import { authSecret } from "../../lib/secrets";
import { CONCIERGE_TOKEN_AUDIENCE, CONCIERGE_TOKEN_ISSUER } from "../../lib/concierge/token";
import { popupTenant } from "../lib/popup";

/**
 * The public design studio talks to the agent from the browser, so the agent
 * is not open to anyone. The page first asks /api/concierge/token (BotID-checked)
 * for a short-lived token signed with the app's AUTH_SECRET; only that gets in.
 */
const studioToken: AuthFn<Request> = withAuthChallenges(async (request) => {
  const token = extractBearerToken(request.headers.get("authorization"));
  if (!token) return null;
  let secret: string;
  try {
    secret = authSecret();
  } catch {
    return null; // no usable secret: fail closed
  }
  const result = await verifyJwtHmac(token, { algorithm: "HS256", issuer: CONCIERGE_TOKEN_ISSUER, audiences: [CONCIERGE_TOKEN_AUDIENCE], secret });
  if (!result.ok) return null;
  const auth = result.sessionAuth;
  // Bind Eve's default approval response policy to this browser's signed identity.
  return popupTenant(auth) ? { ...auth, principalType: "user" } : auth;
}, [{ scheme: "Bearer" }]);

// Auth is tried in order: Vercel OIDC (service-to-service calls), the studio
// token (real visitors), then localDev (only active in local development).
export default eveChannel({
  auth: [vercelOidc(), studioToken, localDev()],
});
