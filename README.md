# LocalSiteKit: a multi-tenant site builder for local service businesses

A Vercel take-home build. A local marketing agency runs websites and lead gen for about 20 service businesses (landscapers, plumbers, roofers). Today each client has its own page builder, every edit is a manual login, and quote requests sit in a shared inbox overnight. This app replaces the per-client sites with one multi-tenant Vercel app and connects to the agency's CRM, so:

- an owner answers five questions and AI drafts a site in about a minute,
- the demo site publishes at a path URL; hostname routing and custom domains are a pilot extension,
- every quote request runs a durable follow-up (owner notified, CRM sync with retries, a nudge if nobody calls back) until someone marks it contacted,
- publishing one business refreshes only that business's pages.

All businesses, people and leads in the demo are made up. The industry photographs are generated illustrations, not customer projects or employee photos.

### Design walkthrough

- **Brazos Valley Landscaping:** an editorial garden lookbook, lawn-care service cards and a landscape project planner.
- **Cedar Creek Plumbing:** a photo-led service desk with above-the-fold coverage and hours, problem-first service choices and a tailored intake.
- **New sites:** the supplied trade selects a presentation and quote language. Roofing and electrical have their own starter treatments; other trades inherit a general layout. The AI writes editable content, not layout code or images.
- **Quote flow:** a service link can preselect the job in an accessible two-step shadcn-style Card flow. The server supplies fixed synthetic contact details. The confirmation displays the actual application request reference; the Leads timeline and external mock show the CRM receipt separately.

**Docs:** [Walkthrough: architecture, code layout and decisions](docs/WALKTHROUGH.md) · [Product feedback](docs/PRODUCT-FEEDBACK.md) · [CRM mock](crm-mock/README.md)

## Live URLs

- Presentation: https://sites.sergiogordon.us
- App (dashboard): https://app.sites.sergiogordon.us/sign-in. Reviewers: click **Start a sandbox**, no passcode needed.
- Tenant sites: https://brazos-valley.sites.sergiogordon.us and https://cedar-creek.sites.sergiogordon.us
- Repo: https://github.com/sergiogordon/site-builder

Sites created from the dashboard are served by path at `https://sites.sergiogordon.us/s/<slug>` (no wildcard certificate yet; see limitations in the walkthrough).

## Vercel products used

| Product | What it does here |
| --- | --- |
| Next.js 16 (shared multi-tenant app, Vercel for Platforms pattern) | Shared application and data model; each site uses trade-specific presentation and its own editable content. |
| `proxy.ts` (runs as Routing Middleware) | Reads the Host, strips spoofable `x-tenant-*` headers, resolves the tenant and rewrites to `/s/<tenantId>`. |
| Global Config (formerly Edge Config) | Fast hostname → tenant lookups in the proxy; Postgres stays the source of truth. |
| AI SDK 7 + AI Gateway | Owner answers → Zod-validated site JSON, with fallback models, per-tenant tags and a template fallback. |
| Workflow | The quote follow-up: notify, CRM sync with backoff, durable `sleep`, nudge, resume on a hook. |
| Cache Components (`use cache`, `cacheTag`, `updateTag`) | Published sites are cached per tenant; Publish invalidates one tenant only. |
| BotID | Classifies quote submissions before anything is written. |
| Vercel Firewall | The demo calls BotID; confirm the separate per-IP Firewall rule in the Vercel dashboard before relying on it. |
| Blob | Logo uploads straight from the browser (`handleUpload`, ownership check, images only, 2 MB). |
| Vercel SDK (Domains) | Add, verify and check custom domains, showing the exact DNS records. |
| OIDC federation | The app calls the external CRM with its own short-lived Vercel identity token. No shared secret. |
| Neon Postgres (Marketplace) | Tenants, site versions, leads, events, outbox. |

## Run it locally

Requirements: Node 22+, pnpm.

```bash
pnpm install
cp .env.example .env.local   # every value is optional locally
pnpm dev                     # http://localhost:3000
```

With no `DATABASE_URL` the app uses embedded PGlite (real Postgres in WASM) in `.pglite/`, and the two demo businesses are seeded on first query.

- Presentation page: http://localhost:3000
- Dashboard: http://app.localhost:3000 (or http://localhost:3000/dashboard). Click **Try it in a sandbox**, or sign in as the demo agency with `DEMO_PASSCODE` (default `demo` locally).
- Tenant sites: http://brazos-valley.localhost:3000 and http://cedar-creek.localhost:3000

Outside Vercel without `AI_GATEWAY_API_KEY`, drafting uses the deterministic template. Without `CRM_URL` (or outside Vercel, where there is no OIDC token) the CRM step records "CRM not configured". BotID bypasses in development.

## Repo layout

```
proxy.ts                  host -> tenant routing (Routing Middleware)
workflows/                the durable quote follow-up
app/page.tsx              customer-facing presentation
app/s/[site]/             published tenant sites (cached per tenant)
app/dashboard/            agency dashboard: sites, editor, leads, settings, domain, inbox
app/api/quote/            quote intake: BotID, validation, start workflow
app/api/blob/             client upload token route
lib/                      data layer, AI drafting, routing, domains, CRM client, server actions
crm-mock/                 the external CRM (Cloudflare Worker)
docs/                     walkthrough and product feedback
```
