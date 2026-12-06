import { eveChannel } from "eve/channels/eve";
import { extractBearerToken, localDev, verifyJwtHmac, vercelOidc, withAuthChallenges, type AuthFn } from "eve/channels/auth";
import { authSecret } from "../../lib/secrets";
import { CONCIERGE_TOKEN_AUDIENCE, CONCIERGE_TOKEN_ISSUER } from "../../lib/concierge/token";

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
  return result.ok ? result.sessionAuth : null;
}, [{ scheme: "Bearer" }]);

export default eveChannel({
  auth: [vercelOidc(), studioToken, localDev()],
});
