import { NextResponse } from "next/server";
import { one, query } from "@/lib/db";
import { logEvent } from "@/lib/leads";
import { notifyOwner } from "@/lib/notify";
import { isDemoQuoteTenant } from "@/lib/contact";

// WALKTHROUGH: only a *sent* estimate can be accepted, and the update is guarded by
// `accepted_at is null`, so double taps notify the owner once.
/** The customer taps "Book my site visit". Recorded once; the owner gets a notice. */
export async function POST(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-z0-9]{20,40}$/.test(token)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const q = await one<{ id: string; tenant_id: string; name: string; phone: string; estimate_status: string }>(
    "select id, tenant_id, name, phone, estimate_status from quote_requests where token = $1", [token]);
  if (!q || q.estimate_status !== "sent") return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Deliver first. The inbox deduplicates retries by (quote_id, kind).
  const visitor = q.name || "Demo visitor";
  await notifyOwner({
    tenantId: q.tenant_id, quoteId: q.id, kind: "accepted", to: null,
    subject: `${visitor} wants a site visit`,
    body: isDemoQuoteTenant(q.tenant_id)
      ? `${visitor} reviewed the demo estimate and tested the site visit request.`
      : `${visitor} (${q.phone}) reviewed the estimate and asked to book a site visit. Call to schedule it.`,
  });
  const rows = await query("update quote_requests set accepted_at = now() where id = $1 and accepted_at is null returning id", [q.id]);
  if (rows.length) await logEvent(q.id, "estimate_accepted");
  return NextResponse.json({ ok: true });
}
