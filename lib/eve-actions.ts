import { SignJWT, jwtVerify } from "jose";

/**
 * The Eve agent runs as its own service, not inside the Next.js server, so its popup tools can't
 * touch the database, Blob or the quote workflow directly. They ask the app instead:
 *
 *   agent/tools/render_concept.ts | submit_quote.ts
 *     -> POST /api/eve/actions with a 2-minute HS256 token (AUTH_SECRET) naming the business
 *     -> app/api/eve/actions/route.ts re-validates everything and does the work.
 *
 * The token is minted only by a tool running in a popup session (agent/lib/popup.ts), and its
 * `tenant` claim comes from the visitor's signed popup token, never from the model.
 */
export const EVE_ACTIONS_PATH = "/api/eve/actions";
export const EVE_ACTIONS_ISSUER = "crewlanding-eve-agent";
export const EVE_ACTIONS_AUDIENCE = "crewlanding-eve-actions";
const TTL_SECONDS = 120;

export type EveActionClaims = { tenant: string; session: string };

const key = (secret: string) => new TextEncoder().encode(secret);

export function signEveActionToken(claims: EveActionClaims, secret: string) {
  return new SignJWT({ tenant: claims.tenant })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(EVE_ACTIONS_ISSUER)
    .setAudience(EVE_ACTIONS_AUDIENCE)
    .setSubject(claims.session)
    .setIssuedAt()
    .setExpirationTime(`${TTL_SECONDS}s`)
    .sign(key(secret));
}

export async function verifyEveActionToken(token: string, secret: string): Promise<EveActionClaims | null> {
  try {
    const { payload } = await jwtVerify(token, key(secret), { algorithms: ["HS256"], issuer: EVE_ACTIONS_ISSUER, audience: EVE_ACTIONS_AUDIENCE });
    if (typeof payload.tenant !== "string" || typeof payload.sub !== "string" || !payload.sub) return null;
    return { tenant: payload.tenant, session: payload.sub };
  } catch {
    return null;
  }
}

/**
 * Where the agent reaches the app. EVE_APP_ORIGIN wins (set it if the defaults don't fit);
 * production uses the project's production domain, a preview its own deployment URL, local dev
 * the Next.js dev server.
 */
export function eveAppOrigin(env: NodeJS.ProcessEnv = process.env) {
  if (env.EVE_APP_ORIGIN) return env.EVE_APP_ORIGIN.replace(/\/$/, "");
  if (env.VERCEL_ENV === "production" && env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (env.VERCEL_URL) return `https://${env.VERCEL_URL}`;
  return `http://localhost:${env.PORT ?? 3000}`;
}
