// WALKTHROUGH: what makes the Eve popup different from the inline designer concierge.
// Both talk to the same agent. Only a token minted for the popup (app/api/concierge/token)
// carries the signed `surface`, `tenant` and `visitor` claims, and only then do the action tools
// (update_design, render_concept, submit_quote) and the popup instructions appear.
// Every tool re-checks the claim and scopes its work to that one business.
import { defineState } from "eve/context";
import { DEFAULT_DESIGN, type Design } from "../../lib/concierge/design";
import { EVE_POPUP_SURFACE, EVE_POPUP_TENANTS } from "../../lib/concierge/token";
import { EVE_VISITOR_PATTERN } from "../../lib/concierge/popup-visitor";
import type { EveActionClaims } from "../../lib/eve-actions";

type Auth = { readonly attributes: Readonly<Record<string, string | readonly string[]>> } | null | undefined;

/** The business this popup session acts for, or null when the caller isn't the popup. */
export function popupTenant(auth: Auth): string | null {
  const surface = auth?.attributes.surface;
  const tenant = auth?.attributes.tenant;
  const visitor = auth?.attributes.visitor;
  if (surface !== EVE_POPUP_SURFACE || typeof tenant !== "string") return null;
  if (typeof visitor !== "string" || !EVE_VISITOR_PATTERN.test(visitor)) return null;
  return EVE_POPUP_TENANTS.includes(tenant) ? tenant : null;
}

/** Same check for code that must not run outside the popup. */
export function requirePopupTenant(auth: Auth): string {
  const tenant = popupTenant(auth);
  if (!tenant) throw new Error("This action is only available in the Eve popup.");
  return tenant;
}

export function popupActionClaims(auth: Auth, session: string): EveActionClaims {
  const tenant = requirePopupTenant(auth);
  return { tenant, session, visitor: auth?.attributes.visitor as string };
}

/**
 * The design this conversation has built so far. Durable per session, so a refresh of the
 * model's memory (compaction) or a redeploy never loses what the homeowner chose.
 * The model only sends patches; the numbers are always recomputed from this.
 */
export const popupDesign = defineState<Design>("crewlanding.popup.design", () => ({ ...DEFAULT_DESIGN }));

/** Photo ids look like m_<alnum>. */
export const PHOTO_ID = /^m_[a-z0-9]+$/;

/**
 * Ask the app to do a popup action (render a concept, submit a quote). See lib/eve-actions.ts.
 * Returns the app's JSON answer; network or auth failures come back as `{ ok: false, error }`.
 */
export async function callApp<T>(action: "render" | "submit", body: Record<string, unknown>, claims: EveActionClaims, signal?: AbortSignal): Promise<T | { ok: false; error: string }> {
  try {
    const { authSecret } = await import("../../lib/secrets");
    const { EVE_ACTIONS_PATH, eveAppOrigin, signEveActionToken } = await import("../../lib/eve-actions");
    const token = await signEveActionToken(claims, authSecret());
    const origin = eveAppOrigin();
    const headers: Record<string, string> = { "content-type": "application/json", authorization: `Bearer ${token}` };
    if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) {
      headers["x-vercel-protection-bypass"] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    } else if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL && origin === `https://${process.env.VERCEL_URL}`) {
      // Vercel Trusted Sources allows a preview to call its own deployment using its runtime identity.
      const { getVercelOidcToken } = await import("@vercel/oidc");
      const oidc = await getVercelOidcToken().catch(() => null);
      if (oidc) headers["x-vercel-trusted-oidc-idp-token"] = oidc;
    }
    const res = await fetch(`${origin}${EVE_ACTIONS_PATH}`, {
      method: "POST", headers, body: JSON.stringify({ action, ...body }),
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(170_000)]) : AbortSignal.timeout(170_000),
    });
    const json = (await res.json().catch(() => null)) as T | { error?: string } | null;
    if (!res.ok || !json) return { ok: false, error: (json as { error?: string } | null)?.error ?? "The site couldn't do that right now." };
    return json as T;
  } catch {
    return { ok: false, error: "The site couldn't be reached right now." };
  }
}
