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

export const EVENT_LABELS: Record<string, string> = {
  received: "Quote request received",
  workflow_started: "Durable workflow started",
  workflow_start_failed: "Workflow could not start",
  owner_notified: "Owner notified",
  estimate_reading: "Reading the photos",
  estimate_scoped: "Job scoped from the photos",
  render_done: "Concept rendering drawn",
  render_skipped: "Rendering skipped",
  estimate_priced: "Priced from the cost sheet",
  estimate_sent: "Estimate sent to the customer",
  estimate_viewed: "Customer opened the estimate",
  estimate_accepted: "Customer asked for a site visit",
  crm_synced: "Sent to CRM",
  crm_retry: "CRM unavailable, retrying",
  crm_failed: "CRM sync failed",
  crm_skipped: "CRM not configured",
  waiting: "Waiting for the owner to call back",
  contacted: "Marked contacted",
  overdue: "Follow-up window passed",
  overdue_nudge: "Reminder sent to owner",
  stale: "Closed as stale",
};
