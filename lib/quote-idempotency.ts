import { query, newId } from "./db";

/**
 * Request-level idempotency for POST /api/quote.
 *
 * The browser generates one key per submission (see components/quote/quote-intake.tsx) and
 * resends the same key on a double-click, a retry after a timeout, or a back-button resubmit.
 * The server keeps one quote per (tenant, key): repeats get the original quote id and token
 * back and never create a second quote, workflow run or CRM lead. The CRM step is already
 * idempotent per quote id (lib/crm.ts), so this closes the gap in front of it.
 */

/** Accepts 16-64 URL-safe characters (a UUID fits). Anything else is treated as "no key". */
export function parseIdempotencyKey(raw: unknown): string | null {
  return typeof raw === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(raw) ? raw : null;
}

export type NewQuote = {
  tenantId: string;
  name: string;
  phone: string;
  email: string | null;
  service: string | null;
  message: string | null;
  token: string;
  address: string | null;
  design: unknown | null;
  idempotencyKey: string | null;
};

export type CreatedQuote = { id: string; token: string; created: boolean };

/**
 * Inserts the quote, or returns the one already saved under the same key.
 * `created` is false for a repeat: the caller must then skip attaching photos and starting
 * the workflow, because the first request already did. The unique index makes this safe even
 * when two identical requests run at the same instant: exactly one insert wins.
 */
export async function createQuoteOnce(q: NewQuote): Promise<CreatedQuote> {
  const id = newId("q");
  const rows = await query<{ id: string; token: string }>(
    `insert into quote_requests (id, tenant_id, name, phone, email, service, message, token, address, concierge_design, idempotency_key)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     on conflict (tenant_id, idempotency_key) where idempotency_key is not null do nothing
     returning id, token`,
    [id, q.tenantId, q.name, q.phone, q.email, q.service, q.message, q.token, q.address, q.design ? JSON.stringify(q.design) : null, q.idempotencyKey],
  );
  if (rows[0]) return { id: rows[0].id, token: rows[0].token, created: true };
  const existing = await query<{ id: string; token: string }>(
    "select id, token from quote_requests where tenant_id = $1 and idempotency_key = $2",
    [q.tenantId, q.idempotencyKey],
  );
  if (!existing[0]) throw new Error("quote insert conflicted but no saved quote was found");
  return { id: existing[0].id, token: existing[0].token, created: false };
}
