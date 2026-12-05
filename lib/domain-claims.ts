import { randomBytes } from "node:crypto";
import { query } from "./db";
import { syncRouting } from "./routing";
import { attachDomain, ownershipProven, projectHasDomain } from "./domains";

/**
 * A custom-domain claim is inert until proven: it does not route traffic, is
 * not written to Global Config, and does not block anyone else from claiming
 * the same hostname. Only one claim per hostname can ever be verified (partial
 * unique index), and verification needs a TXT token only the claimant sees.
 */
export function newClaimToken() {
  return randomBytes(16).toString("hex");
}

/**
 * Applies a fresh check result to the stored claim. Returns whether the claim is
 * now verified. Routing keys are written only on the unverified->verified edge
 * and removed on the way back, so an unverified claim never touches routing.
 */
export async function reconcileClaim(t: { id: string; slug: string }, hostname: string, wasVerified: boolean, live: boolean) {
  if (live === wasVerified) return wasVerified;
  if (live) {
    // Another tenant verified this hostname first: the unique index refuses us.
    const rows = await query(
      "update domains set verified = true where tenant_id = $1 and hostname = $2 and verified = false and not exists (select 1 from domains d where d.hostname = $2 and d.verified) returning id",
      [t.id, hostname],
    ).catch(() => []);
    if (!rows.length) return false;
    return true;
  }
  const rows = await query("update domains set verified = false where tenant_id = $1 and hostname = $2 and verified returning id", [t.id, hostname]);
  if (rows.length) await syncRouting(t.id, t.slug, [], [hostname]); // clears any legacy key
  return false;
}

/**
 * Attaches a claim's hostname to the Vercel project, but only once the TXT proof
 * passes, and only if the host isn't already on the project (then it is
 * project-level or someone else's). Records attached_by_app only for an
 * attachment this call created, so removal never detaches anything else.
 */
export async function attachIfProven(tenantId: string, hostname: string, token: string | null | undefined) {
  if (!(await ownershipProven(hostname, token))) return;
  if ((await projectHasDomain(hostname)) !== false) return; // already attached, or can't tell: leave it alone
  const res = await attachDomain(hostname);
  if (res.fresh) await query("update domains set attached_by_app = true where tenant_id = $1 and hostname = $2", [tenantId, hostname]);
}
