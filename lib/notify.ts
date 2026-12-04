import { query, newId } from "./db";

/**
 * Owner and customer notifications. Every message lands in the in-app inbox (outbox table),
 * keyed on (quote_id, kind) so a retried workflow step can never send twice.
 * If RESEND_API_KEY and EMAIL_FROM are set and the business has an email,
 * the same message also goes out by email.
 */
export async function notifyOwner(input: {
  tenantId: string;
  quoteId: string;
  kind: "new_quote" | "overdue_nudge" | "estimate" | "accepted";
  to: string | null;
  subject: string;
  body: string;
}): Promise<"inbox" | "email" | "duplicate"> {
  const viaEmail = Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM && input.to);
  // Inbox-only messages are delivered the moment the row exists. Email rows
  // stay undelivered until the provider confirms, so a retry after a provider
  // error sends again instead of treating the row as done.
  const inserted = await query<{ id: string }>(
    `insert into outbox (id, tenant_id, quote_id, kind, to_addr, subject, body, delivered_via, delivered_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8, case when $8 = 'inbox' then now() end)
     on conflict (quote_id, kind) do nothing returning id`,
    [newId("msg"), input.tenantId, input.quoteId, input.kind, input.to || "owner inbox", input.subject, input.body, viaEmail ? "email" : "inbox"],
  );
  if (inserted.length === 0) {
    const prior = await query<{ delivered_via: string; delivered_at: string | null }>(
      "select delivered_via, delivered_at from outbox where quote_id = $1 and kind = $2", [input.quoteId, input.kind]);
    const pendingEmail = viaEmail && prior[0]?.delivered_via === "email" && !prior[0]?.delivered_at;
    if (!pendingEmail) return "duplicate";
  }
  if (!viaEmail) return "inbox";
  // The provider's Idempotency-Key makes a resend after an ambiguous failure safe.
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `${input.quoteId}:${input.kind}`,
    },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: input.to, subject: input.subject, text: input.body }),
  });
  if (!res.ok) throw new Error(`Email provider returned ${res.status}`);
  await query("update outbox set delivered_at = now() where quote_id = $1 and kind = $2", [input.quoteId, input.kind]);
  return "email";
}
