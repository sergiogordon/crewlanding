import { Suspense } from "react";
import { PageSkeleton } from "@/components/skeleton";
import { connection } from "next/server";
import { CheckCircle2, CircleDashed, Mail, Phone } from "lucide-react";
import { requireSession, tenantForSession } from "@/lib/auth";
import { query } from "@/lib/db";
import { EVENT_LABELS, type LeadEvent, type QuoteRow } from "@/lib/leads";
import { AutoRefresh } from "@/components/auto-refresh";
import { CrmBadge, LeadBadge, ago, windowLabel } from "@/components/badges";
import { ContactedButton } from "./contacted-button";
import { CrmPanel } from "@/components/crm-panel";

export default function LeadsPage(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <LeadsPageContent {...props} />
    </Suspense>
  );
}

async function LeadsPageContent({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const s = await requireSession();
  const t = (await tenantForSession(id, s))!;
  const quotes = await query<QuoteRow>("select * from quote_requests where tenant_id = $1 order by created_at desc limit 50", [t.id]);
  const events = quotes.length
    ? await query<LeadEvent>("select * from lead_events where quote_id = any($1::text[]) order by at, id", [quotes.map((q) => q.id)])
    : [];
  const byQuote = new Map<string, LeadEvent[]>();
  for (const e of events) byQuote.set(e.quote_id, [...(byQuote.get(e.quote_id) ?? []), e]);

  return (
    <div className="space-y-4">
      <AutoRefresh ms={4000} />
      <Suspense fallback={<div className="card h-12 animate-pulse" />}>
        <CrmPanel />
      </Suspense>
      <p className="text-sm text-muted">
        Every request runs a durable follow-up: notify the owner, send it to the CRM (with retries), then wait {windowLabel(t.follow_up_minutes)} for a callback before nudging. This page refreshes on its own.
      </p>
      {quotes.length === 0 && (
        <div className="card px-6 py-12 text-center">
          <p className="font-medium">No quote requests yet</p>
          <p className="mt-1 text-sm text-muted">Open the live site, send a request, and watch it appear here with each workflow step.</p>
        </div>
      )}
      <ul className="space-y-3">
        {quotes.map((q) => {
          const ev = byQuote.get(q.id) ?? [];
          return (
            <li key={q.id} id={q.id} className="card scroll-mt-24 overflow-hidden">
              <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold">{q.name}</h3>
                    <LeadBadge status={q.status} />
                    <CrmBadge status={q.crm_status} />
                  </div>
                  <p className="mt-1 text-sm text-muted">{q.service || "General request"} · {ago(q.created_at)}</p>
                  {q.message && <p className="mt-2 max-w-prose text-sm">&ldquo;{q.message}&rdquo;</p>}
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    <a href={`tel:${q.phone.replace(/[^0-9+]/g, "")}`} className="inline-flex items-center gap-1 hover:underline"><Phone className="size-3.5" aria-hidden /> {q.phone}</a>
                    {q.email && <a href={`mailto:${q.email}`} className="inline-flex items-center gap-1 hover:underline"><Mail className="size-3.5" aria-hidden /> {q.email}</a>}
                  </div>
                </div>
                {q.status !== "contacted" && <ContactedButton quoteId={q.id} />}
              </div>
              <ol className="border-t border-line bg-panel px-4 py-3 sm:px-5">
                {ev.map((e, i) => {
                  const last = i === ev.length - 1;
                  const waiting = last && e.type === "waiting" && q.status !== "contacted";
                  return (
                    <li key={e.id} className="relative flex gap-3 pb-2 last:pb-0">
                      {!last && <span className="absolute left-[7px] top-4 h-full w-px bg-line" aria-hidden />}
                      {waiting ? <CircleDashed className="relative mt-0.5 size-[15px] shrink-0 animate-spin text-amber-600 [animation-duration:3s]" aria-hidden />
                        : <CheckCircle2 className={`relative mt-0.5 size-[15px] shrink-0 ${/failed|retry|overdue|stale/.test(e.type) ? "text-amber-600" : "text-emerald-600"}`} aria-hidden />}
                      <div className="min-w-0 text-sm">
                        <span className="font-medium">{EVENT_LABELS[e.type] ?? e.type}</span>
                        {e.detail && <span className="text-muted"> · {e.detail}</span>}
                        <span className="ml-2 font-mono text-xs text-muted">{new Date(e.at).toLocaleTimeString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit", second: "2-digit" })}</span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
