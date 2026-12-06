/**
 * Client for the agency's CRM. In this demo the CRM is a small mock running on
 * Cloudflare Workers (outside Vercel), so the lead crosses a real network and
 * trust boundary. Auth is the deployment's own Vercel OIDC token (no shared
 * secret to rotate): the Worker checks issuer, audience and project_id against
 * Vercel's public JWKS. Writes carry an Idempotency-Key so retries are safe.
 */
import { getVercelOidcToken } from "@vercel/oidc";
import { one, query } from "./db";
import { DRILL_SECONDS } from "./demo";

export type CrmLead = {
  quoteId: string;
  orgId: string;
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
  | { ok: false; retryable: boolean; status: number; retryAfterSeconds?: number; error: string; drill?: boolean; simulated?: boolean }
  | { ok: false; skipped: true };

/** Local development only: lets `CRM_URL` point at the in-app stand-in (/api/dev-crm) without an OIDC token. */
const devInsecure = () => process.env.NODE_ENV !== "production" && process.env.CRM_DEV_INSECURE === "1";

async function authHeader(): Promise<string | null> {
  try {
    return `Bearer ${await getVercelOidcToken()}`;
  } catch {
    // Off-Vercel (local dev without `vercel env pull`) there is no OIDC token.
    return devInsecure() ? "Bearer dev" : null;
  }
}

// ---------- Outage drill ----------
// A reviewer can switch the CRM "off" for their own workspace only. While the
// drill is on, this client marks each of that workspace's requests with
// X-Simulate-Outage and the CRM itself answers 503 + Retry-After for those
// requests. Nobody else's leads are affected, and the failure still comes from
// the external system over the network, so the workflow's retries are real.

export async function drillActive(orgId: string): Promise<number> {
  const row = await one<{ left: number }>(
    "select extract(epoch from (crm_drill_until - now()))::int as left from org_flags where org_id = $1 and crm_drill_until > now()",
    [orgId],
  );
  return Math.max(0, row?.left ?? 0);
}

export async function setDrill(orgId: string, on: boolean) {
  await query(
    `insert into org_flags (org_id, crm_drill_until) values ($1, ${on ? `now() + interval '${DRILL_SECONDS} seconds'` : "null"})
     on conflict (org_id) do update set crm_drill_until = excluded.crm_drill_until`,
    [orgId],
  );
}

/** Older deployments of the CRM mock don't know the drill header. Ask once per instance. */
let crmHonorsDrill: boolean | null = null;
async function crmSupportsDrill(): Promise<boolean> {
  if (crmHonorsDrill !== null) return crmHonorsDrill;
  const res = await crmRequest("/status");
  const body = res?.ok ? ((await res.json().catch(() => ({}))) as { drill?: boolean }) : {};
  crmHonorsDrill = body.drill === true;
  return crmHonorsDrill;
}

export function crmConfigured() {
  return Boolean(process.env.CRM_URL);
}

/**
 * One attempt to deliver a lead. Never throws: returns a CrmResult that tells the
 * workflow step (syncToCrmStep in workflows/quote-follow-up.ts) whether to stop,
 * retry, or give up. Retry policy lives there; this function only classifies:
 * network error / 429 / 5xx = retryable, other 4xx = permanent.
 */
export async function pushLeadToCrm(lead: CrmLead): Promise<CrmResult> {
  const base = process.env.CRM_URL;
  if (!base) return { ok: false, skipped: true };
  const auth = await authHeader();
  if (!auth) return { ok: false, skipped: true };
  const drill = (await drillActive(lead.orgId)) > 0;
  if (drill && !(await crmSupportsDrill())) {
    // The deployed CRM predates the drill header, so it would accept the lead.
    // Fail the attempt here instead, and say so in the timeline.
    return { ok: false, retryable: true, status: 503, retryAfterSeconds: 10, error: "drill (simulated in the app)", drill: true, simulated: true };
  }
  const { orgId: _orgId, ...body } = lead;
  let res: Response;
  try {
    res = await fetch(`${base.replace(/\/$/, "")}/leads`, {
      method: "POST",
      headers: {
        Authorization: auth,
        "Content-Type": "application/json",
        // WHY: if a response is lost (timeout, dropped connection) the workflow can't know whether the
        // CRM saved the lead. Resending the same key is safe either way.
        // Decision: the quote id is the idempotency key. The CRM enforces it, so
        // a retry after an ambiguous failure can never create a second lead.
        "Idempotency-Key": lead.quoteId,
        ...(drill ? { "X-Simulate-Outage": "1" } : {}),
      },
      body: JSON.stringify(body),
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
  return { ok: false, retryable, status: res.status, retryAfterSeconds: retryAfter, error: (await res.text().catch(() => "")).slice(0, 200), drill };
}

/** Calls a CRM admin/read endpoint with the same OIDC identity (dashboard use). */
export async function crmRequest(path: string, init?: RequestInit): Promise<Response | null> {
  const base = process.env.CRM_URL;
  if (!base) return null;
  const auth = await authHeader();
  if (!auth) return null;
  return fetch(`${base.replace(/\/$/, "")}${path}`, {
    ...init,
    headers: { ...(init?.headers ?? {}), Authorization: auth, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  }).catch(() => null);
}

export function crmPublicUrl(): string | null {
  return process.env.CRM_URL ? process.env.CRM_URL.replace(/\/$/, "") + "/" : null;
}
