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
  const inserted = await query<{ id: string }>(
    `insert into outbox (id, tenant_id, quote_id, kind, to_addr, subject, body, delivered_via)
     values ($1,$2,$3,$4,$5,$6,$7,$8)
     on conflict (quote_id, kind) do nothing returning id`,
    [newId("msg"), input.tenantId, input.quoteId, input.kind, input.to || "owner inbox", input.subject, input.body, viaEmail ? "email" : "inbox"],
  );
  if (inserted.length === 0) return "duplicate";
  if (!viaEmail) return "inbox";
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
  return "email";
}
