import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ArrowRight, ArrowUpRight, Bot, CircleCheck, Clock, Globe, Inbox, Layers, Rocket, Sparkles, Zap } from "lucide-react";
import { query } from "@/lib/db";
import { appUrl } from "@/lib/hosts";

export const metadata = {
  title: "LocalSiteKit on Vercel · Customer walkthrough",
  description: "How a local marketing agency launches client sites in minutes and follows up every lead, on one multi-tenant Vercel app.",
};

const PAINS = [
  { icon: Clock, title: "New client sites take days", body: "Copy, page-builder setup and DNS per client. The agency can't onboard faster than its slowest designer." },
  { icon: Layers, title: "Every change is a login", body: "A new phone number or seasonal promo means signing in to one of ~20 separate sites and hoping nothing else breaks." },
  { icon: Inbox, title: "Leads sit in an inbox", body: "A 9 PM quote request waits until someone checks a shared inbox. A lead that waits a day is often a lost job, and the ad spend that bought it is wasted." },
  { icon: Bot, title: "Spam buries real leads", body: "Contact forms fill with bots, so owners stop trusting the inbox at all." },
];

const PRODUCTS = [
  { name: "AI SDK + AI Gateway", why: "Turn a short business brief into an editable draft. The schema checks structure, Gateway can try fallback models, and a clearly labeled template keeps onboarding usable if generation fails." },
  { name: "Next.js Cache Components", why: "One app hosts many businesses. Publish invalidates only the edited tenant’s content; other sites retain their cache. The owner—not the model—decides what goes live." },
  { name: "Vercel Workflow", why: "Save the quote, notify the owner in-app, sync to the external CRM, and wait for follow-up. Retries and the contacted callback live in the workflow rather than a cron-driven state machine." },
];

const DEMO_STEPS = [
  { t: "Draft a site", d: "Start a sandbox with fictional business details. Check whether the editor labels the draft as model-generated or a template." },
  { t: "Publish and compare", d: "Publish, edit one detail, and compare the updated site with the unchanged second business." },
  { t: "Send a sample quote", d: "Submit fictional contact details, then look for the same CRM receipt ID in the agency dashboard and external mock." },
  { t: "Follow up", d: "Wait for the short demo timer, look for Overdue, then mark the lead contacted. Rehearse CRM failure separately, not against the shared demo." },
];

const ROLLOUT = [
  { t: "Preview", d: "Every change ships to a preview deployment first; we check the two demo businesses and run the quote flow end to end." },
  { t: "Shadow", d: "One real client on a platform subdomain, built from their current content. Their old site stays live; leads go to both." },
  { t: "Canary", d: "Point that client's domain at Vercel. The old site stays up for a week as a fallback." },
  { t: "Cutover", d: "Move the rest in batches of five, quietest clients first." },
  { t: "Rollback", d: "Repoint DNS or remove the domain. Keep the lead store intact and reconcile pending or failed CRM receipts before declaring the rollback complete." },
];

export default function Presentation() {
  return (
    <div className="bg-white">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
          <span className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="grid size-7 place-items-center rounded-md bg-ink text-[11px] text-white">LS</span> LocalSiteKit
          </span>
          <nav className="flex items-center gap-1 text-sm">
            <a href="#problem" className="hidden rounded-md px-3 py-1.5 text-muted hover:text-ink md:block">Problem</a>
            <a href="#architecture" className="hidden rounded-md px-3 py-1.5 text-muted hover:text-ink md:block">Architecture</a>
            <a href="#rollout" className="hidden rounded-md px-3 py-1.5 text-muted hover:text-ink md:block">Rollout</a>
            <Link href={appUrl("/sign-in")} className="btn-primary px-3 py-1.5">Live demo <ArrowRight className="size-4" aria-hidden /></Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden border-b border-line">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_60%_at_50%_0%,rgba(0,0,0,0.06),transparent)]" aria-hidden />
          <div className="relative mx-auto max-w-4xl px-5 py-20 text-center sm:py-28">
            <p className="chip mx-auto">Customer walkthrough · Lone Star Local Marketing (demo agency)</p>
            <h1 className="mt-6 text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
              Launch a client site in minutes. Follow up every lead, every time.
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-lg text-muted text-pretty">
              One multi-tenant Vercel app replaces a separate site stack for each client. AI drafts each site from the owner&apos;s answers, and every quote request runs a durable follow-up until someone calls back.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link href={appUrl("/sign-in")} className="btn-primary px-5 py-3">Open the live demo <ArrowRight className="size-4" aria-hidden /></Link>
              <a href="/s/brazos-valley" className="btn-ghost px-5 py-3">See a demo business <ArrowUpRight className="size-4" aria-hidden /></a>
            </div>
            <p className="mt-4 text-xs text-muted">Fictional showcase. Use sample business and contact details only.</p>
          </div>
        </section>

        <Section id="problem" kicker="1 · What you told me" title="Sites take days to launch, and leads sit overnight.">
          <div className="grid gap-4 sm:grid-cols-2">
            {PAINS.map((p) => (
              <div key={p.title} className="card p-5">
                <p.icon className="size-5" aria-hidden />
                <h3 className="mt-3 font-semibold">{p.title}</h3>
                <p className="mt-1 text-[15px] leading-relaxed text-muted">{p.body}</p>
              </div>
            ))}
          </div>
          <p className="mt-6 rounded-lg bg-panel p-4 text-sm text-muted"><strong>Illustrative, not measured:</strong> Five delayed quote requests × a 20% close rate × $1,000 per job puts $1,000 in potential revenue at risk.</p>
          <blockquote className="mt-8 border-l-2 border-ink pl-4 text-lg">
            &ldquo;When a homeowner fills out a quote form at 9 PM, who sees it, and how long until someone calls them back?&rdquo;
          </blockquote>
        </Section>

        <Section id="architecture" kicker="2 · Today's stack and the target boundary" title="Replace the hosting. Connect what already works. Leave the rest.">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card p-5">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Today</h3>
              <Flow nodes={["~20 page-builder / WordPress sites", "Contact form emails a shared inbox", "Someone checks it… eventually", "Manual copy into the CRM"]} tone="muted" />
              <p className="mt-4 text-sm text-muted">Every edit is a login per site. Nothing tracks whether a lead was called.</p>
            </div>
            <div className="card p-5">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Target</h3>
              <Flow nodes={["One Vercel app, a site per business", "Quote form → BotID → durable Workflow", "In-app notice + lead pushed to the external CRM", "Reminder if nobody calls back in time"]} tone="ink" />
              <p className="mt-4 text-sm text-muted">A new client gets a site in the shared app, not a separate project.</p>
            </div>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Boundary label="Replace" items={["Per-client hosting and page builders", "Manual per-site edits", "Inbox-only lead handling"]} />
            <Boundary label="Connect" items={["The agency's CRM (system of record)", "Existing client domains in a later rollout"]} />
            <Boundary label="Stays outside" items={["Registrars and DNS", "Google Business Profile and Ads", "The CRM itself"]} />
          </div>
        </Section>

        <Section kicker="3 · Product choices" title="Three pieces carry the demo.">
          <div className="grid gap-3 sm:grid-cols-3">
            {PRODUCTS.map((p) => (
              <article key={p.name} className="card p-5">
                <CircleCheck className="size-5" aria-hidden />
                <h3 className="mt-3 font-semibold">{p.name}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{p.why}</p>
              </article>
            ))}
          </div>
          <p className="mt-4 text-sm text-muted">Supporting pieces: Routing Middleware, Global Config with a database fallback, Postgres, BotID and Firewall. Storage and custom domains are outside the live walkthrough.</p>
        </Section>

        <Section kicker="4 · Live demo" title="Four steps, from first draft to a call back.">
          <div className="mb-4 rounded-lg bg-panel p-4 text-sm text-muted">
            <strong>Real:</strong> deployed app, draft generation and publishing, and the workflow’s connection to an independently hosted mock.
            {" "}<strong>Seeded:</strong> two fictional businesses, sample contact details and a shortened follow-up window. No real customer records or callbacks.
          </div>
          <ol className="grid gap-3 sm:grid-cols-2">
            {DEMO_STEPS.map((step, i) => (
              <li key={step.t} className="card p-5">
                <span className="font-mono text-xs text-muted">0{i + 1}</span>
                <h3 className="mt-1 font-semibold">{step.t}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{step.d}</p>
              </li>
            ))}
          </ol>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href={appUrl("/sign-in")} className="btn-primary">Open the dashboard <ArrowRight className="size-4" aria-hidden /></Link>
            <Link href="/s/brazos-valley" className="btn-ghost">Brazos Valley Landscaping <ArrowUpRight className="size-4" aria-hidden /></Link>
            <Link href="/s/cedar-creek" className="btn-ghost">Cedar Creek Plumbing <ArrowUpRight className="size-4" aria-hidden /></Link>
          </div>
        </Section>

        <Section id="rollout" kicker="5 · Rollout, measures and limits" title="Prove it with one client before changing the rest.">
          <ol className="grid gap-3 md:grid-cols-5">
            {ROLLOUT.map((r, i) => (
              <li key={r.t} className="card p-4">
                <span className="font-mono text-xs text-muted">{i + 1}</span>
                <h3 className="mt-1 font-semibold">{r.t}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{r.d}</p>
              </li>
            ))}
          </ol>
          <div className="mt-6">
            <Suspense fallback={<div className="card h-32 animate-pulse" />}>
              <LiveNumbers />
            </Suspense>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Target icon={Rocket} label="New client site" value="Under 1 hour" note="Time from brief to publish" />
            <Target icon={Zap} label="Leads followed up within 24h" value="100%" note="From receipt and contact timestamps" />
            <Target icon={Inbox} label="Lost leads" value="Zero" note="Reconcile the quote log with CRM receipts" />
          </div>
          <p className="mt-4 text-sm text-muted">Demo counters are not pilot results. Start with three pilot customers over 30 days. Production identity, tenant-owned domains, CRM replay and business analytics are follow-on work. AI validation: check the schema, verify the model/template label, and review claims before publishing.</p>
        </Section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-8 text-sm text-muted">
          <span>LocalSiteKit · a Vercel take-home demo</span>
          <span className="inline-flex items-center gap-3"><a href="https://github.com/sergiogordon/site-builder" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline underline-offset-2 hover:text-ink">Source on GitHub</a><span className="inline-flex items-center gap-1"><Globe className="size-3.5" aria-hidden /> Built with Next.js 16 on Vercel</span></span>
        </div>
      </footer>
    </div>
  );
}

function Section({ id, kicker, title, children }: { id?: string; kicker: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-16 border-b border-line">
      <div className="mx-auto max-w-6xl px-5 py-16 sm:py-20">
        <p className="font-mono text-xs uppercase tracking-wider text-muted">{kicker}</p>
        <h2 className="mt-2 max-w-3xl text-2xl font-semibold tracking-tight text-balance sm:text-3xl">{title}</h2>
        <div className="mt-8">{children}</div>
      </div>
    </section>
  );
}

function Flow({ nodes, tone }: { nodes: string[]; tone: "muted" | "ink" }) {
  return (
    <ol className="mt-4 space-y-2">
      {nodes.map((n, i) => (
        <li key={n} className="flex items-center gap-3">
          <span className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-medium ${tone === "ink" ? "bg-ink text-white" : "bg-panel text-muted ring-1 ring-line"}`}>{i + 1}</span>
          <span className={`text-[15px] ${tone === "muted" ? "text-muted" : ""}`}>{n}</span>
        </li>
      ))}
    </ol>
  );
}

function Boundary({ label, items }: { label: string; items: string[] }) {
  return (
    <div className="rounded-lg border border-dashed border-line p-4">
      <h3 className="text-sm font-semibold">{label}</h3>
      <ul className="mt-2 space-y-1 text-sm text-muted">{items.map((i) => <li key={i}>{i}</li>)}</ul>
    </div>
  );
}

function Target({ icon: I, label, value, note }: { icon: typeof Rocket; label: string; value: string; note: string }) {
  return (
    <div className="rounded-xl border border-dashed border-line p-5">
      <div className="flex items-center gap-1.5 text-xs text-muted"><I className="size-4" aria-hidden /> Pilot target · {label}</div>
      <div className="mt-1 text-2xl font-semibold tracking-tight">{value}</div>
      <div className="text-xs text-muted">{note}</div>
    </div>
  );
}

async function LiveNumbers() {
  await connection();
  const rows = await query<{ sites: number; leads: number; followed: number; median_min: number | null; bots: number; ai: number; ai_ok: number; ai_ms: number | null }>(
    `select
       (select count(*)::int from tenants) as sites,
       (select count(*)::int from quote_requests) as leads,
       (select count(*)::int from quote_requests where status = 'contacted') as followed,
       (select round((percentile_cont(0.5) within group (order by extract(epoch from (contacted_at - created_at))/60))::numeric, 1)::float from quote_requests where contacted_at is not null) as median_min,
       (select count(*)::int from bot_blocks) as bots,
       (select count(*)::int from ai_generations) as ai,
       (select count(*)::int from ai_generations where ok) as ai_ok,
       (select round(avg(ms))::int from ai_generations where ok) as ai_ms`,
  ).catch(() => []);
  const r = rows[0];
  const cells = [
    { icon: Sparkles, label: "Sites on the platform", value: r ? String(r.sites) : "n/a" },
    { icon: Inbox, label: "Leads followed up", value: r ? `${r.followed} of ${r.leads}` : "n/a" },
    { icon: Clock, label: "Median time to callback", value: r?.median_min != null ? `${r.median_min} min` : "n/a" },
    { icon: Bot, label: "Spam requests blocked", value: r ? String(r.bots) : "n/a" },
    { icon: Zap, label: "AI drafts (model / template)", value: r ? `${r.ai_ok} / ${r.ai - r.ai_ok}` : "n/a" },
    { icon: Rocket, label: "Avg AI draft time", value: r?.ai_ms != null ? `${(r.ai_ms / 1000).toFixed(1)} s` : "n/a" },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
      {cells.map((c) => (
        <div key={c.label} className="card p-4">
          <div className="flex items-center gap-1.5 text-xs text-muted"><c.icon className="size-4" aria-hidden /> Demo · {c.label}</div>
          <div className="mt-1 text-xl font-semibold tracking-tight">{c.value}</div>
        </div>
      ))}
    </div>
  );
}
