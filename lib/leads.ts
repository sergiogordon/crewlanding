import { query, one } from "./db";
import type { TenantRow } from "./auth";

export type QuoteRow = {
  id: string;
  tenant_id: string;
  name: string;
  phone: string;
  email: string | null;
  service: string | null;
  message: string | null;
  status: "new" | "contacted" | "overdue" | "stale";
  crm_status: "pending" | "synced" | "retrying" | "failed" | "skipped";
  workflow_run_id: string | null;
  created_at: string;
  contacted_at: string | null;
  token: string | null;
  address: string | null;
  estimate_status: "none" | "working" | "sent" | "failed";
  estimate_sent_at: string | null;
  accepted_at: string | null;
  /** The designer concierge's design selections, when the quote came from it. */
  concierge_design?: unknown;
};

export type LeadEvent = { id: number; quote_id: string; type: string; detail: string | null; at: string };

export async function logEvent(quoteId: string, type: string, detail?: string) {
  await query("insert into lead_events (quote_id, type, detail) values ($1, $2, $3)", [quoteId, type, detail ?? null]);
}

/** For steps that may be retried: writes the event only if this quote doesn't have one of this type (and detail) yet. */
export async function logEventOnce(quoteId: string, type: string, detail?: string) {
  await query(
    `insert into lead_events (quote_id, type, detail)
     select $1, $2, $3 where not exists (select 1 from lead_events where quote_id = $1 and type = $2)`,
    [quoteId, type, detail ?? null],
  );
}

export async function quoteWithTenant(quoteId: string) {
  return one<QuoteRow & { t: TenantRow }>(
    `select q.*, row_to_json(t.*) as t from quote_requests q join tenants t on t.id = q.tenant_id where q.id = $1`,
    [quoteId],
  );
}

export { EVENT_LABELS } from "./lead-labels";
