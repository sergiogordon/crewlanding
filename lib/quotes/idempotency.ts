import { HookConflictError } from "workflow/errors";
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
 * submission is unfinished, repeats the (idempotent) setup and uses startQuoteOnce() so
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

// The first workflow step leaves a durable marker even if the caller lost
// the start response and the SDK hook has since expired.
export async function quoteInitialized(quoteId: string): Promise<boolean> {
  const rows = await query(
    `select 1 from quote_requests where id = $1 and
      (workflow_run_id is not null or estimate_status = 'failed' or exists
       (select 1 from lead_events where quote_id = $1 and type = 'workflow_started'))`, [quoteId]);
  return rows.length > 0;
}

export type QuoteHook = { token: string; minRetention: number };

export async function startQuoteOnce(id: string, launch: (hook: QuoteHook) => Promise<{ runId: string }>) {
  if (await quoteInitialized(id)) return;
  const token = "quote:" + id + ":start";
  // Admission and token reservation are atomic, even across servers.
  let runId: string;
  try {
    ({ runId } = await launch({ token, minRetention: 86400000 }));
  } catch (error) {
    if (!HookConflictError.is(error) || error.token !== token || !error.conflictingRunId) throw error;
    runId = error.conflictingRunId;
  }
  await query("update quote_requests set workflow_run_id = $1 where id = $2 and workflow_run_id is null", [runId, id]);
}
