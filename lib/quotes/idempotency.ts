import { query, newId } from "../db";
import type { ImageModel } from "../rendering/image-models";

/**
 * Request-level idempotency for POST /api/quote.
 *
 * The browser generates one key per submission (see components/quote/quote-intake.tsx) and
 * resends the same key on a double-click, a retry after a timeout, or a back-button resubmit.
 * The server keeps one quote per (tenant, key): repeats get the original quote id and token
 * back and never create a second quote, workflow run or lead.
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
  imageModel?: ImageModel;
};

export type CreatedQuote = { id: string; token: string; created: boolean };

/**
 * Inserts the quote, or returns the one already saved under the same key.
 * `created` is false for a repeat. The first request may still be working, may have finished,
 * or may have failed after this insert; the caller checks quoteInitialized() and, if the
 * submission is unfinished, repeats the (idempotent) setup and uses claimWorkflowStart() so
 * the workflow starts exactly once. The unique index makes the insert itself safe when two
 * identical requests run at the same instant: exactly one wins.
 */
export async function createQuoteOnce(q: NewQuote): Promise<CreatedQuote> {
  const id = newId("q");
  const rows = await query<{ id: string; token: string }>(
    `insert into quote_requests (id, tenant_id, name, phone, email, service, message, token, address, concierge_design, idempotency_key, requested_image_model)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     on conflict (tenant_id, idempotency_key) where idempotency_key is not null do nothing
     returning id, token`,
    [id, q.tenantId, q.name, q.phone, q.email, q.service, q.message, q.token, q.address, q.design ? JSON.stringify(q.design) : null, q.idempotencyKey, q.imageModel ?? null],
  );
  if (rows[0]) return { id: rows[0].id, token: rows[0].token, created: true };
  const existing = await query<{ id: string; token: string }>(
    "select id, token from quote_requests where tenant_id = $1 and idempotency_key = $2",
    [q.tenantId, q.idempotencyKey],
  );
  if (!existing[0]) throw new Error("quote insert conflicted but no saved quote was found");
  return { id: existing[0].id, token: existing[0].token, created: false };
}

/** True once a submission needs nothing more: its workflow has a run id, or the failed start was recorded. */
export async function quoteInitialized(quoteId: string): Promise<boolean> {
  const rows = await query<{ workflow_run_id: string | null; estimate_status: string | null }>(
    "select workflow_run_id, estimate_status from quote_requests where id = $1", [quoteId]);
  return Boolean(rows[0]?.workflow_run_id) || rows[0]?.estimate_status === "failed";
}

/**
 * Claims the right to start the quote's workflow. Exactly one caller gets `true`, so a repeat
 * that arrives while the first request is still working, or after it failed part-way, can
 * safely try to finish the job: whoever holds the claim starts the workflow, everyone else
 * skips it. A claim that never produced a run id (the request died before start() returned)
 * can be taken again after `staleSeconds`.
 */
export async function claimWorkflowStart(quoteId: string, staleSeconds = 60): Promise<boolean> {
  const rows = await query(
    `update quote_requests set workflow_claimed_at = now()
      where id = $1 and workflow_run_id is null and estimate_status <> 'failed'
        and (workflow_claimed_at is null or workflow_claimed_at < now() - make_interval(secs => $2))
      returning id`,
    [quoteId, staleSeconds],
  );
  return rows.length > 0;
}
