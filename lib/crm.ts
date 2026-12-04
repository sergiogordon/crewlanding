/**
 * Client for the agency's CRM. In this demo the CRM is a small mock running on
 * Cloudflare Workers (outside Vercel), so the lead crosses a real network and
 * trust boundary. Auth is the deployment's own Vercel OIDC token (no shared
 * secret to rotate): the Worker checks issuer, audience and project_id against
 * Vercel's public JWKS. Writes carry an Idempotency-Key so retries are safe.
 */
import { getVercelOidcToken } from "@vercel/oidc";

export type CrmLead = {
  quoteId: string;
  business: string;
  tenantSlug: string;
  name: string;
  phone: string;
  email: string | null;
  service: string | null;
  message: string | null;
  createdAt: string;
};

export type CrmResult =
  | { ok: true; crmId: string; duplicate: boolean }
  | { ok: false; retryable: boolean; status: number; retryAfterSeconds?: number; error: string }
  | { ok: false; skipped: true };

export async function pushLeadToCrm(lead: CrmLead): Promise<CrmResult> {
  const base = process.env.CRM_URL;
  if (!base) return { ok: false, skipped: true };
  let token: string;
  try {
    token = await getVercelOidcToken();
  } catch {
    // Off-Vercel (local dev without `vercel env pull`) there is no OIDC token.
    return { ok: false, skipped: true };
  }
  let res: Response;
  try {
    res = await fetch(`${base.replace(/\/$/, "")}/leads`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "Idempotency-Key": lead.quoteId,
      },
      body: JSON.stringify(lead),
      signal: AbortSignal.timeout(8_000),
    });
  } catch (err) {
    return { ok: false, retryable: true, status: 0, error: err instanceof Error ? err.message : "network error" };
  }
  if (res.ok) {
    const data = (await res.json().catch(() => ({}))) as { id?: string; duplicate?: boolean };
    return { ok: true, crmId: data.id ?? "unknown", duplicate: Boolean(data.duplicate) };
  }
  const retryAfter = Number(res.headers.get("retry-after")) || undefined;
  const retryable = res.status === 429 || res.status >= 500;
  return { ok: false, retryable, status: res.status, retryAfterSeconds: retryAfter, error: (await res.text().catch(() => "")).slice(0, 200) };
}

/** Calls a CRM admin/read endpoint with the same OIDC identity (dashboard use). */
export async function crmRequest(path: string, init?: RequestInit): Promise<Response | null> {
  const base = process.env.CRM_URL;
  if (!base) return null;
  let token: string;
  try {
    token = await getVercelOidcToken();
  } catch {
    return null;
  }
  return fetch(`${base.replace(/\/$/, "")}${path}`, {
    ...init,
    headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  }).catch(() => null);
}

export function crmPublicUrl(): string | null {
  return process.env.CRM_URL ? process.env.CRM_URL.replace(/\/$/, "") + "/" : null;
}
