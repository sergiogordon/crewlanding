import { randomBytes } from "node:crypto";
import { query } from "./db";
import { syncRouting } from "./routing";
import { attachDomain, detachDomain, ownershipProven, projectHasDomain } from "./domains";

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
export type Claim = { id: string; hostname: string; verify_token: string | null };

export async function reconcileClaim(t: { id: string; slug: string }, claim: Claim, wasVerified: boolean, live: boolean) {
  const hostname = claim.hostname;
  if (live === wasVerified) return wasVerified;
  if (live) {
    // Another tenant verified this hostname first: the unique index refuses us.
    const rows = await query(
      "update domains set verified = true where id = $1 and tenant_id = $2 and hostname = $3 and verify_token = $4 and verified = false and not exists (select 1 from domains d where d.hostname = $3 and d.verified) returning id",
      [claim.id, t.id, hostname, claim.verify_token],
    ).catch(() => []);
    if (!rows.length) return false;
    return true;
  }
  const rows = await query("update domains set verified = false where id = $1 and tenant_id = $2 and hostname = $3 and verify_token = $4 and verified returning id", [claim.id, t.id, hostname, claim.verify_token]);
  if (rows.length) await syncRouting(t.id, t.slug, [], [hostname]); // clears any legacy key
  return false;
}

/**
 * Attaches a claim's hostname to the Vercel project, but only once the TXT proof
 * passes, and only if the host isn't already on the project (then it is
 * project-level or someone else's). Records attached_by_app only for an
 * attachment this call created, so removal never detaches anything else.
 */
export async function attachIfProven(tenantId: string, claim: Claim) {
  const { hostname, verify_token: token } = claim;
  if (!(await ownershipProven(hostname, token))) return;
  if ((await projectHasDomain(hostname)) !== false) return; // already attached, or can't tell: leave it alone
  const res = await attachDomain(hostname);
  if (res.fresh) await query("update domains set attached_by_app = true where id = $1 and tenant_id = $2 and hostname = $3 and verify_token = $4", [claim.id, tenantId, hostname, claim.verify_token]);
}

/**
 * Detaches a host from the Vercel project after its claim was removed. Only an
 * attachment this app made for that claim is touched. The "still in use" check
 * and the Vercel call can't be one transaction, so after detaching we look again
 * and re-attach if another claim verified in between (the domain page also
 * re-attaches any proven claim on load, so this self-heals either way).
 */
export async function detachRemovedClaim(hostname: string, attachedByApp: boolean, platformOwned: boolean) {
  if (!attachedByApp || platformOwned) return;
  if ((await query("select 1 from domains where hostname = $1 and verified", [hostname])).length) return;
  await detachDomain(hostname);
  const raced = await query<{ id: string; verify_token: string | null; tenant_id: string }>("select id, verify_token, tenant_id from domains where hostname = $1 and verified", [hostname]);
  if (raced[0]) {
    const res = await attachDomain(hostname);
    if (res.fresh) await query("update domains set attached_by_app = true where id = $1", [raced[0].id]);
  }
}
