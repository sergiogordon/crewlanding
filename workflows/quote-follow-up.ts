import { createHook, sleep, FatalError, RetryableError, getStepMetadata } from "workflow";
import { contactedToken } from "@/lib/tokens";

/**
 * Durable follow-up for every quote request (Vercel Workflow).
 *
 *   received -> notify owner -> sync to CRM (retries with backoff)
 *            -> wait for "contacted" OR the follow-up window, whichever is first
 *            -> if the window passes: mark overdue + nudge the owner
 *            -> wait again (3x the window) -> close as stale
 *
 * Each step is retried on its own and its result is recorded, so a crash or a
 * CRM outage never loses the lead and never sends the owner two emails.
 * The wait costs nothing while it sleeps, whether it's 2 minutes or 2 days.
 */
export async function quoteFollowUp(quoteId: string) {
  "use workflow";

  const { followUpMinutes } = await recordStart(quoteId);
  await notifyOwnerStep(quoteId);
  await syncToCrmStep(quoteId);

  const contacted = createHook<{ by: string }>({ token: contactedToken(quoteId) });
  const contactedP = contacted.then(() => "contacted" as const);
  await recordWaiting(quoteId, followUpMinutes);

  const first = await Promise.race([contactedP, sleep(`${followUpMinutes}m`).then(() => "timeout" as const)]);
  if (first === "contacted") {
    await recordContacted(quoteId);
    return { quoteId, outcome: "contacted" };
  }

  const stillOpen = await markOverdueAndNudge(quoteId);
  if (!stillOpen) return { quoteId, outcome: "contacted" };

  const second = await Promise.race([contactedP, sleep(`${followUpMinutes * 3}m`).then(() => "timeout" as const)]);
  if (second === "contacted") {
    await recordContacted(quoteId);
    return { quoteId, outcome: "contacted-late" };
  }
  await closeAsStale(quoteId);
  return { quoteId, outcome: "stale" };
}

async function recordStart(quoteId: string) {
  "use step";
  const { quoteWithTenant, logEvent } = await import("@/lib/leads");
  const q = await quoteWithTenant(quoteId);
  if (!q) throw new FatalError(`Quote ${quoteId} not found`);
  await logEvent(quoteId, "workflow_started");
  return { followUpMinutes: Math.max(1, Number(q.t.follow_up_minutes) || 1440) };
}

async function notifyOwnerStep(quoteId: string) {
  "use step";
  const { quoteWithTenant, logEvent } = await import("@/lib/leads");
  const { notifyOwner } = await import("@/lib/notify");
  const q = await quoteWithTenant(quoteId);
  if (!q) throw new FatalError(`Quote ${quoteId} not found`);
  const via = await notifyOwner({
    tenantId: q.tenant_id,
    quoteId,
    kind: "new_quote",
    // Public reviewer demo: never send an email, even when Resend is configured.
    to: null,
    subject: `New quote request from ${q.name}`,
    body: [
      `${q.name} asked for a quote${q.service ? ` (${q.service})` : ""}.`,
      `Phone: ${q.phone}`,
      q.email ? `Email: ${q.email}` : null,
      q.message ? `\n"${q.message}"` : null,
      `\nCall them back within ${q.t.follow_up_minutes} minutes, then mark it contacted in the dashboard.`,
    ]
      .filter(Boolean)
      .join("\n"),
  });
  if (via !== "duplicate") await logEvent(quoteId, "owner_notified", via === "email" ? "by email and in-app inbox" : "in-app inbox");
}

async function syncToCrmStep(quoteId: string) {
  "use step";
  const { quoteWithTenant, logEvent } = await import("@/lib/leads");
  const { pushLeadToCrm } = await import("@/lib/crm");
  const { query } = await import("@/lib/db");
  const q = await quoteWithTenant(quoteId);
  if (!q) throw new FatalError(`Quote ${quoteId} not found`);
  const meta = getStepMetadata();
  const r = await pushLeadToCrm({
    quoteId,
    // The external mock has a public receipt page. Never render user-entered
    // business names, slugs or service copy there.
    business: q.t.id === "t_demo_brazos" ? "Brazos Valley (demo)" : q.t.id === "t_demo_cedar" ? "Cedar Creek (demo)" : "Sandbox business (demo)",
    tenantSlug: q.t.id === "t_demo_brazos" ? "brazos-valley" : q.t.id === "t_demo_cedar" ? "cedar-creek" : "sandbox",
    name: q.name,
    phone: q.phone,
    email: q.email,
    service: q.service ? "Sample service" : null,
    message: q.message,
    createdAt: new Date(q.created_at).toISOString(),
  });
  if ("skipped" in r) {
    await query("update quote_requests set crm_status = 'skipped' where id = $1", [quoteId]);
    await logEvent(quoteId, "crm_skipped");
    return;
  }
  if (r.ok) {
    await query("update quote_requests set crm_status = 'synced' where id = $1", [quoteId]);
    await logEvent(quoteId, "crm_synced", `CRM id ${r.crmId}${r.duplicate ? " (already there, not duplicated)" : ""}`);
    return;
  }
  const lastAttempt = meta.attempt >= meta.maxAttempts;
  if (r.retryable && !lastAttempt) {
    await query("update quote_requests set crm_status = 'retrying' where id = $1", [quoteId]);
    const waitS = r.retryAfterSeconds ?? Math.min(15 * 2 ** (meta.attempt - 1), 120);
    await logEvent(quoteId, "crm_retry", `Attempt ${meta.attempt} of ${meta.maxAttempts}: CRM returned ${r.status || "no response"}. Next try in ${waitS}s.`);
    throw new RetryableError(`CRM returned ${r.status}`, { retryAfter: waitS * 1000 });
  }
  // Out of retries or a non-retryable error: keep the lead, flag it, move on.
  await query("update quote_requests set crm_status = 'failed' where id = $1", [quoteId]);
  await logEvent(quoteId, "crm_failed", `CRM returned ${r.status || "no response"} after ${meta.attempt} attempts. Lead kept here.`);
}
syncToCrmStep.maxRetries = 8;

async function recordWaiting(quoteId: string, minutes: number) {
  "use step";
  const { logEvent } = await import("@/lib/leads");
  await logEvent(quoteId, "waiting", `Up to ${minutes} min`);
}

async function recordContacted(quoteId: string) {
  "use step";
  const { logEvent } = await import("@/lib/leads");
  const { query } = await import("@/lib/db");
  const rows = await query(
    "update quote_requests set status = 'contacted', contacted_at = coalesce(contacted_at, now()) where id = $1 and status <> 'contacted' returning id",
    [quoteId],
  );
  if (rows.length) await logEvent(quoteId, "contacted");
}

/** Returns false if the owner already marked it contacted (e.g. before the hook existed). */
async function markOverdueAndNudge(quoteId: string) {
  "use step";
  const { quoteWithTenant, logEvent } = await import("@/lib/leads");
  const { notifyOwner } = await import("@/lib/notify");
  const { query } = await import("@/lib/db");
  const q = await quoteWithTenant(quoteId);
  if (!q) throw new FatalError(`Quote ${quoteId} not found`);
  if (q.status === "contacted") return false;
  const changed = await query("update quote_requests set status = 'overdue' where id = $1 and status = 'new' returning id", [quoteId]);
  if (changed.length) await logEvent(quoteId, "overdue");
  const via = await notifyOwner({
    tenantId: q.tenant_id,
    quoteId,
    kind: "overdue_nudge",
    // Public reviewer demo: never send an email, even when Resend is configured.
    to: null,
    subject: `Reminder: ${q.name} is still waiting for a call`,
    body: `${q.name} (${q.phone}) asked for a quote and hasn't been contacted yet. Call them back, then mark it contacted in the dashboard.`,
  });
  if (via !== "duplicate") await logEvent(quoteId, "overdue_nudge");
  return true;
}

async function closeAsStale(quoteId: string) {
  "use step";
  const { logEvent } = await import("@/lib/leads");
  const { query } = await import("@/lib/db");
  const rows = await query("update quote_requests set status = 'stale' where id = $1 and status <> 'contacted' returning id", [quoteId]);
  if (rows.length) await logEvent(quoteId, "stale");
}
