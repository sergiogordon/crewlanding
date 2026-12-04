import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ArrowRight, ArrowUpRight, Bot, CircleCheck, Clock, Globe, Inbox, Layers, Rocket, ShieldCheck, Sparkles, Workflow, Zap } from "lucide-react";
import { query } from "@/lib/db";
import { appUrl, siteUrl } from "@/lib/hosts";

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
  { name: "Next.js 16 on Vercel (Platforms)", why: "One shared multi-tenant app. Clients differ only by content and branding, so one codebase and one deploy serve all of them." },
  { name: "Routing Middleware (proxy.ts)", why: "Reads the host, strips spoofed x-tenant-* headers, resolves the tenant and rewrites. Unknown hosts get a 404, not a redirect loop." },
  { name: "Global Config", why: "Hostname → tenant reads at the edge, off the database. Postgres stays the source of truth; Global Config is the fast copy written on publish." },
  { name: "AI SDK + AI Gateway", why: "Owner answers → schema-validated site JSON. Gateway fallback models keep onboarding up during a provider outage; usage is tagged per tenant for cost." },
  { name: "Cache Components", why: "Each site is cached with cacheTag('tenant:<id>'). Publish calls updateTag, so only that business refreshes." },
  { name: "Workflow", why: "Every quote request is a durable run: notify, sync to the CRM with retries, wait for a callback, nudge. Survives crashes and outages without a queue or cron." },
  { name: "BotID + Firewall", why: "Invisible bot check on the quote endpoint plus a per-IP rate limit, so one site's spam can't degrade the others." },
  { name: "Blob + Domains API", why: "Logo uploads straight from the browser. Custom domains with the exact DNS record, live only once Vercel says verified and not misconfigured." },
];

const DEMO_STEPS = [
  { t: "Create a business site", d: "Five questions, an AI draft in seconds, reviewed before anything goes live." },
  { t: "Edit and publish", d: "Change a service, publish, and watch only that site's footer timestamp change." },
  { t: "Change a phone number", d: "Business details update the live site instantly. The other business stays untouched." },
  { t: "Submit a quote", d: "On the live site. BotID checks it, then the follow-up workflow starts." },
  { t: "Watch the follow-up", d: "Owner notified, lead in the external CRM, a 2-minute demo window, then a nudge unless someone marks it contacted." },
  { t: "Connect a custom domain", d: "Exact DNS record shown; live only when Vercel verifies it." },
];

const ROLLOUT = [
  { t: "Preview", d: "Every change ships to a preview deployment first; we check the two demo businesses and run the quote flow end to end." },
  { t: "Shadow", d: "One real client on a platform subdomain, built from their current content. Their old site stays live; leads go to both." },
  { t: "Canary", d: "Point that client's domain at Vercel. The old site stays up for a week as a fallback." },
  { t: "Cutover", d: "Move the rest in batches of five, quietest clients first." },
  { t: "Rollback", d: "Repoint DNS or remove the domain. No data loss, since every lead is also in the CRM." },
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
              One multi-tenant Vercel app replaces twenty separate sites. AI drafts each site from the owner&apos;s answers, and every quote request runs a durable follow-up until someone calls back.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link href={appUrl("/sign-in")} className="btn-primary px-5 py-3">Open the live demo <ArrowRight className="size-4" aria-hidden /></Link>
              <a href={siteUrl("brazos-valley")} className="btn-ghost px-5 py-3">See a demo business <ArrowUpRight className="size-4" aria-hidden /></a>
            </div>
            <p className="mt-4 text-xs text-muted">All businesses, leads and phone numbers here are made up.</p>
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
          <blockquote className="mt-8 border-l-2 border-ink pl-4 text-lg">
            &ldquo;When a homeowner fills out a quote form at 9 PM, who sees it, and how long until someone calls them back?&rdquo;
          </blockquote>
        </Section>

        <Section kicker="2 · Today's stack and the target boundary" title="Replace the hosting. Connect what already works. Leave the rest.">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card p-5">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Today</h3>
              <Flow nodes={["~20 page-builder / WordPress sites", "Contact form emails a shared inbox", "Someone checks it… eventually", "Manual copy into the CRM"]} tone="muted" />
              <p className="mt-4 text-sm text-muted">Every edit is a login per site. Nothing tracks whether a lead was called.</p>
            </div>
            <div className="card p-5">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Target</h3>
              <Flow nodes={["One Vercel app, a site per business", "Quote form → BotID → durable Workflow", "Owner notified + lead pushed to the CRM", "Reminder if nobody calls back in time"]} tone="ink" />
              <p className="mt-4 text-sm text-muted">A new client is a row and a subdomain, not a project.</p>
            </div>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Boundary label="Replace" items={["Per-client hosting and page builders", "Manual per-site edits", "Inbox-only lead handling"]} />
            <Boundary label="Connect" items={["The agency's CRM (system of record)", "Owners' email", "Clients' existing domains"]} />
            <Boundary label="Stays outside" items={["Registrars and DNS", "Google Business Profile and Ads", "The CRM itself"]} />
          </div>
        </Section>

        <Section kicker="3 · Live demo" title="Six steps, about ten minutes.">
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {DEMO_STEPS.map((s, i) => (
              <li key={s.t} className="card p-5">
                <span className="font-mono text-xs text-muted">0{i + 1}</span>
                <h3 className="mt-1 font-semibold">{s.t}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{s.d}</p>
              </li>
            ))}
          </ol>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href={appUrl("/sign-in")} className="btn-primary">Open the dashboard <ArrowRight className="size-4" aria-hidden /></Link>
            <a href={siteUrl("brazos-valley")} className="btn-ghost">Brazos Valley Landscaping <ArrowUpRight className="size-4" aria-hidden /></a>
            <a href={siteUrl("cedar-creek")} className="btn-ghost">Cedar Creek Plumbing <ArrowUpRight className="size-4" aria-hidden /></a>
          </div>
        </Section>

        <Section id="architecture" kicker="4 · How it works" title="Eight Vercel products, each doing one real job.">
          <div className="card overflow-x-auto p-5">
            <ArchDiagram />
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {PRODUCTS.map((p) => (
              <div key={p.name} className="flex gap-3 rounded-lg border border-line p-4">
                <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
                <div>
                  <h3 className="text-sm font-semibold">{p.name}</h3>
                  <p className="mt-0.5 text-sm leading-relaxed text-muted">{p.why}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <div className="card p-5">
              <h3 className="flex items-center gap-2 font-semibold"><Workflow className="size-4" aria-hidden /> The quote follow-up, step by step</h3>
              <ol className="mt-3 space-y-2 text-sm">
                {["Lead saved first, then the workflow starts (quote id = idempotency key)", "Owner notified once, even if the step retries", "POST to the external CRM with an Idempotency-Key; 5xx → retry with backoff, never a lost lead", "Wait for “contacted” or the follow-up window, whichever comes first", "Window passes → mark overdue and nudge the owner", "Still nothing → close as stale, kept for reporting"].map((x, i) => (
                  <li key={x} className="flex gap-3"><span className="font-mono text-xs text-muted">{i + 1}</span><span>{x}</span></li>
                ))}
              </ol>
            </div>
            <div className="card p-5">
              <h3 className="flex items-center gap-2 font-semibold"><ShieldCheck className="size-4" aria-hidden /> Guardrails</h3>
              <ul className="mt-3 space-y-2 text-sm">
                {[
                  "Routing identifies a tenant; it never authorizes. Every dashboard read and write is scoped to the signed-in organization.",
                  "Sign-in cookies live only on the app host, so tenant subdomains can't read them.",
                  "AI drafts, the owner decides: Zod-validated output, no phone/prices/licenses from the model, template fallback, nothing live without Publish.",
                  "Per-account AI cap and per-IP rate limit for the public demo.",
                ].map((x) => <li key={x} className="flex gap-2"><span aria-hidden>·</span><span>{x}</span></li>)}
              </ul>
            </div>
          </div>
        </Section>

        <Section kicker="5 · Proof" title="What the demo shows, and what a pilot has to prove.">
          <Suspense fallback={<div className="card h-32 animate-pulse" />}>
            <LiveNumbers />
          </Suspense>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Target icon={Rocket} label="New client site" value="Under 1 hour" note="Today: days" />
            <Target icon={Zap} label="Leads followed up within 24h" value="100%" note="Tracked per lead, not guessed" />
            <Target icon={Inbox} label="Lost leads" value="Zero" note="Every lead also lands in the CRM" />
          </div>
          <p className="mt-3 text-xs text-muted">Top row: live numbers from this demo&apos;s made-up data. Bottom row: pilot targets, not results.</p>
        </Section>

        <Section id="rollout" kicker="6 · Rollout" title="Preview, shadow, canary, cutover, with a one-step rollback.">
          <ol className="grid gap-3 md:grid-cols-5">
            {ROLLOUT.map((r, i) => (
              <li key={r.t} className="card p-4">
                <span className="font-mono text-xs text-muted">{i + 1}</span>
                <h3 className="mt-1 font-semibold">{r.t}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{r.d}</p>
              </li>
            ))}
          </ol>
          <div className="card mt-4 p-5">
            <h3 className="font-semibold">30-day pilot</h3>
            <p className="mt-1 text-[15px] text-muted">Three clients. Success means each new site is live in under an hour, every lead is followed up within 24 hours, and no lead is lost, measured from the lead timeline, not from memory.</p>
          </div>
        </Section>

        <Section kicker="7 · In one sentence each" title="Why now, why Vercel, and why not move the CRM.">
          <div className="grid gap-4 md:grid-cols-3">
            <OneLiner q="Why now" a="Every client you add today adds another site to babysit; the platform makes the twenty-first client as cheap as the second." />
            <OneLiner q="Why Vercel here" a="Routing, caching, durable workflows, bot protection and AI with fallbacks are platform features, so the agency writes the business logic and nothing else." />
            <OneLiner q="Why not move the CRM too" a="It's the system of record your team already lives in; we connect to it with retries and idempotency instead of risking a migration." />
          </div>
        </Section>

        <Section kicker="8 · Tradeoffs and limits" title="What I chose, and what this demo doesn't do.">
          <div className="grid gap-4 md:grid-cols-2">
            <ul className="card space-y-2 p-5 text-sm">
              {[
                ["Shared app vs a project per client", "Shared, because clients differ only in content. Project-per-client fits when a client needs its own code or release cycle."],
                ["Global Config vs a DB lookup", "Fast reads off the database, at the cost of keeping two copies in sync. Postgres is the source of truth; the proxy falls back to it."],
                ["Workflow vs queue + cron", "Durable sleep, per-step retries and resume-on-hook without writing a state machine."],
                ["Custom domains", "Owners misconfigure DNS. The mitigation is showing the exact record and checking Vercel's misconfigured flag before saying live."],
              ].map(([k, v]) => <li key={k}><span className="font-medium">{k}.</span> <span className="text-muted">{v}</span></li>)}
            </ul>
            <ul className="card space-y-2 p-5 text-sm text-muted">
              {[
                "No billing or client invoicing.",
                "One polished theme with five accent colors, not a page builder.",
                "Per-tenant traffic analytics isn't built (would need custom events tagged per tenant).",
                "Demo sign-in instead of a full identity provider; the org-scoping it enforces is the same.",
                "The CRM is a mock on Cloudflare Workers that can be switched into an outage to show retries.",
                "No real client data anywhere.",
              ].map((x) => <li key={x} className="flex gap-2"><span aria-hidden>·</span>{x}</li>)}
            </ul>
          </div>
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

function OneLiner({ q, a }: { q: string; a: string }) {
  return (
    <div className="card p-5">
      <h3 className="font-semibold">{q}</h3>
      <p className="mt-1 text-[15px] leading-relaxed text-muted">{a}</p>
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

function ArchDiagram() {
  const box = "rounded-lg border border-line bg-white px-3 py-2 text-center text-xs font-medium shadow-sm";
  const ext = "rounded-lg border border-dashed border-line bg-panel px-3 py-2 text-center text-xs font-medium";
  const arrow = <span className="text-muted" aria-hidden>→</span>;
  return (
    <div className="min-w-[44rem] space-y-4 text-sm">
      <div className="flex items-center gap-2">
        <span className={ext}>Visitor<br /><span className="font-normal text-muted">slug.domain or own domain</span></span>{arrow}
        <span className={box}>proxy.ts<br /><span className="font-normal text-muted">Routing Middleware</span></span>{arrow}
        <span className={box}>Global Config<br /><span className="font-normal text-muted">host → tenant</span></span>{arrow}
        <span className={box}>Tenant page<br /><span className="font-normal text-muted">use cache + cacheTag</span></span>{arrow}
        <span className={box}>Neon Postgres</span>
      </div>
      <div className="flex items-center gap-2 pl-8">
        <span className={box}>Quote form</span>{arrow}
        <span className={box}>Firewall + BotID</span>{arrow}
        <span className={box}>Workflow<br /><span className="font-normal text-muted">notify · CRM · wait · nudge</span></span>{arrow}
        <span className={ext}>CRM mock<br /><span className="font-normal text-muted">Cloudflare Worker</span></span>
        <span className={ext}>Owner inbox / email</span>
      </div>
      <div className="flex items-center gap-2">
        <span className={ext}>Agency / owner</span>{arrow}
        <span className={box}>Dashboard<br /><span className="font-normal text-muted">app host only</span></span>{arrow}
        <span className={box}>AI SDK → AI Gateway<br /><span className="font-normal text-muted">fallback models</span></span>
        <span className={box}>Publish → updateTag</span>
        <span className={box}>Blob</span>
        <span className={box}>Domains API</span>
      </div>
    </div>
  );
}
