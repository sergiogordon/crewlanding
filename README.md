# CrewLanding

A multi-tenant site builder for landscaping crews (and other local trades). Each crew gets a branded landing site with a lead-capture quote flow. Homeowners can describe their yard in plain language, or send photos, and get a rendering and a priced estimate back in minutes.

Built as the Vercel Solutions Architect take-home. All businesses, people, prices and leads in the demo are made up.

**Docs:** [Walkthrough: architecture, code map, decisions](docs/WALKTHROUGH.md) · [Designer Concierge](docs/CONCIERGE.md) · [Product feedback](docs/PRODUCT-FEEDBACK.md) · [CRM mock](crm-mock/README.md)

## Contents

- [Live URLs](#live-urls)
- [Try it in five minutes](#try-it-in-five-minutes)
- [Local setup](#local-setup)
- [Environment variables](#environment-variables)
- [Architecture](#architecture)
- [Repo layout](#repo-layout)
- [Approach](#approach)
- [What is real and what is sample](#what-is-real-and-what-is-sample)

## Live URLs

- Presentation (customer-facing): https://sites.sergiogordon.us
- Demo landscaper: https://brazos-valley.sites.sergiogordon.us
- Agency dashboard: https://app.sites.sergiogordon.us/sign-in. Click **Start a sandbox**; no passcode needed.

## Try it in five minutes

1. **Design with the concierge.** On the demo landscaper's site, open the design studio and tell the Designer Concierge what you want ("black mulch", "roses instead of hedges", "make it modern"). The preview and the estimate update together. Click **Get this quote** to send it.
2. **Send photos.** Pick a service, tap **Use sample photos** (or add your own), and send. The next page shows the workflow's progress live, then the estimate: a before/after slider and an itemized price.
3. **Break the CRM.** Start a sandbox, create a site from an example brief, publish it, and open **Leads**. Click **Start outage drill**, then request an estimate on your site. The CRM lane shows `HTTP 503` attempts and a retry countdown while the customer lane still reaches "Estimate sent". When the 45-second drill ends, the lead lands in the CRM once.
4. **Change a price.** Open **Cost sheet**, change the crew rate or a unit cost, save, and request another estimate.

The drill only affects the signed-in workspace's own leads, so it is safe to run while others use the demo.

## Local setup

Requirements: Node 22+ and pnpm.

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

- With no `DATABASE_URL`, the app uses embedded PGlite in `.pglite/` and seeds the two demo businesses.
- Without `AI_GATEWAY_API_KEY`, estimates and site drafts use their labeled template fallbacks.
- Set `EVE_DISABLED=1` to run without the Eve agent. Eve needs AI Gateway reachable at startup, and `next start` needs `eve build` first.
- To exercise CRM retries offline, set `CRM_URL=http://localhost:3000/api/dev-crm` and `CRM_DEV_INSECURE=1` (an in-app stand-in that only exists outside production).

Local URLs:

- Presentation: http://localhost:3000
- Demo sites: http://localhost:3000/s/brazos-valley and http://localhost:3000/s/cedar-creek
- Dashboard: http://localhost:3000/sign-in (sandbox, or the `DEMO_PASSCODE` value)

Scripts:

| Command | What it does |
| --- | --- |
| `pnpm dev` | Dev server |
| `pnpm build` / `pnpm start` | Production build and server |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm test` | `tsx --test tests/*.test.ts` |
| `node --test tests/*.test.mjs` | The `.mjs` tests (Node 24+, in-memory Postgres, no services needed) |

## Environment variables

Copy `.env.example` to `.env.local`. Everything is optional locally unless noted.

| Variable | Purpose | If unset |
| --- | --- | --- |
| `ROOT_DOMAIN` | Root domain for tenant subdomains (`<slug>.<root>`, dashboard at `app.<root>`) | Use `/s/<slug>` paths |
| `DATABASE_URL` | Neon Postgres (`POSTGRES_URL` is also read) | Embedded PGlite in `.pglite/` |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob for photos and renderings | Stored in Postgres |
| `EDGE_CONFIG`, `EDGE_CONFIG_ID` | Global Config (Edge Config) read connection and store id for tenant routing | Database lookup |
| `VERCEL_API_TOKEN`, `VERCEL_TEAM_ID` | Writing routing and domains through the Vercel API | Domain features limited |
| `AUTH_SECRET`, `ADMIN_SECRET` | Sessions and the admin seed route | **Required on Vercel/production**; placeholders are refused. Locally `AUTH_SECRET` may be empty (random per run) |
| `DEMO_PASSCODE` | Passcode for the demo agency sign-in | **Required on Vercel/production** |
| `CRM_URL` | CRM endpoint (the Cloudflare Worker mock). Auth is the deployment's Vercel OIDC token | CRM sync skipped |
| `CRM_DEV_INSECURE` | Local only: allow the in-app `/api/dev-crm` stand-in | Off |
| `AI_GATEWAY_API_KEY` | AI Gateway key for local use (OIDC on Vercel) | Template fallbacks |
| `AI_PRIMARY_MODEL` | Primary text model | `openai/gpt-5-mini` in `.env.example` |
| `AI_FALLBACK_MODELS` | Comma-separated fallback models | `deepseek/deepseek-v4-flash` in `.env.example` |
| `AI_VISION_MODEL`, `AI_VISION_FALLBACK_MODELS` | Photo-reading models for estimates | `google/gemini-2.5-flash` |
| `AI_RENDER_MODEL`, `AI_RENDER_FALLBACK_MODELS` | Image-edit models for renderings | Defaults in `.env.example` |
| `DAILY_ESTIMATE_AI_LIMIT_PER_ORG` | Estimate model calls per workspace per day | `90` |
| `DEMO_REAL_CONTACT`, `RESEND_API_KEY`, `EMAIL_FROM` | Private rehearsal only: accept real contact details and email the estimate | Sample contact substituted, no email |
| `EVE_DISABLED` | `1` runs the site without the Eve agent | Agent enabled |
| `AI_FORCE_FALLBACK` | `1` forces the template fallback path (testing) | Off |
| `PGLITE_DIR` | Override the embedded PGlite directory | `.pglite/` |

Vercel-provided variables (`VERCEL`, `VERCEL_ENV`, `VERCEL_OIDC_TOKEN`, `VERCEL_PROJECT_ID`) are set by the platform.

## Architecture

- **Next.js 16 on Vercel**, multi-tenant by subdomain (`ROOT_DOMAIN`). `proxy.ts` maps host to tenant; published sites use `use cache` with a per-tenant tag, so Publish refreshes only that business.
- **Data:** Neon Postgres for quotes and designs, Vercel Blob for uploads, Edge Config (Global Config) for tenant routing config.
- **Durable workflow:** one Workflow run per lead (`workflows/quote-follow-up.ts`): save the lead, sync to the CRM with retries, read photos with a vision model, price in code from the owner's cost sheet, send the estimate, then wait for the owner's callback and nudge if needed.
- **AI:** AI SDK through Vercel AI Gateway. Models scope the job; **prices are always computed in code** (`lib/estimate/pricing.ts`).
- **Designer Concierge:** an Eve agent (`agent/`) plus shadcn UI (`components/concierge/`). See [docs/CONCIERGE.md](docs/CONCIERGE.md).
- **CRM:** a Cloudflare Worker mock (`crm-mock/`) that verifies the app's Vercel OIDC token, so there is no shared secret.
- **Protection:** BotID on public endpoints, a Vercel Firewall rate-limit rule on `POST /api/quote`, and Deployment Protection on previews with a shareable bypass link for reviewers. The Firewall rule and Deployment Protection are project settings, not code in this repo.

Full diagrams, data model and tradeoffs: [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md).

## Repo layout

```
agent/                         Eve designer concierge (instructions, tools, channel)
app/api/quote/                 public intake: BotID, validation, photo upload, start workflow
app/api/concierge/             short-lived token for the concierge
app/api/draft/                 streamed site drafting
app/e/[token]/                 the customer's live estimate page
app/s/[site]/                  published tenant sites (cached per tenant)
app/dashboard/                 agency dashboard: sites, live leads, cost sheet, editor
components/concierge/          concierge chat and live design preview
components/site/               storefront, themed per trade
components/ui/                 shadcn/ui components
crm-mock/                      the external CRM (Cloudflare Worker)
docs/                          walkthrough, concierge notes, product feedback
lib/estimate/                  pricing engine, cost sheets, model calls, media storage
lib/concierge/                 design object and token shared by preview and estimate
lib/trades.ts                  what each trade asks for and how it is themed
proxy.ts                       host -> tenant routing
tests/                         node:test suites (.test.ts via tsx, .test.mjs via node)
workflows/quote-follow-up.ts   the durable run for every lead
```

## Approach

### What it is

CrewLanding is a multi-tenant site builder for landscaping companies. Each crew gets a branded landing site with a lead-capture quote flow, and homeowners can design their yard in plain language and get an instant, accurate estimate.

### The differentiator: a conversational Designer Concierge

The centerpiece is a Designer Concierge in the design studio: a chat-driven design assistant built on Vercel's Eve framework and the Vercel AI SDK, rendered with Vercel's shadcn component registry. Instead of fiddling with controls, a homeowner just says what they want ("black mulch", "roses instead of hedges", "more color", "scale up the stone", "make it modern"), and the concierge updates the live preview and the price estimate together, in real time. This turns a static quote form into a guided, collaborative design session.

### Pricing that stays honest

The quote the homeowner sees in the concierge is the quote they get. When they click "Get this quote", the full concierge design object travels with the request, so the server-side estimate reproduces the concierge's exact line items and range rather than recomputing a different number. The matched range (~$2,250–$2,950 in the demo) is deliberately presented as a range: a committed single number tends to scare customers off, while a tight range keeps them moving forward.

### CRM integration, done idempotently

On submit, the quote flows through a durable workflow to a CRM (a Cloudflare Worker mock for the demo). The CRM step is idempotent: each quote carries an `Idempotency-Key` tied to its quote id, retries reuse it, and the Worker dedupes on the key in KV, so a single submission produces exactly one CRM receipt even under retries. This covers workflow and network retries for a given quote id; the client-side gap is the first item under "What I'd do next".

### Platform and architecture

- Next.js on Vercel, multi-tenant by subdomain (`ROOT_DOMAIN`).
- Neon Postgres for quote and design persistence; Vercel Blob for uploads; Edge Config for tenant config.
- AI routing through Vercel AI Gateway: gpt-5-mini primary, with deepseek / qwen fallbacks.
- Vercel Deployment Protection on previews, with a shareable bypass link for reviewers.
- A Vercel Firewall rate-limit rule on `POST /api/quote` to blunt abuse of the lead endpoint.

### What I'd do next

- Harden the client submit against same-tick double-clicks and post-timeout retries with a synchronous submit guard plus a request-level idempotency key.
- Confirm rate limits so the estimate polling never hits 429 while still protecting `/api/quote` and uploads.

## What is real and what is sample

- **Real:** the hosted app, the workflow runs, the model calls through AI Gateway, the pricing engine and editable cost sheet, and the network hop to a CRM hosted on Cloudflare Workers.
- **Sample:** every business, price and person. The public form substitutes a sample contact on the server, so no real details are stored and no email is sent (`lib/demo.ts`). If no model is reachable, the estimate uses a labeled template scope and skips the rendering.
- **Sample photos:** the landscaping samples use a real house, so every "after" is drawn live: "1950s Ranch-style House California" by Mcheath at English Wikipedia, public domain, via [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:1950s_Ranch-style_House_California.jpg). The design studio uses bundled illustrative references, not live renderings of the visitor's property.
