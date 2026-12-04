# Walkthrough

How the site builder is put together, where things live in the code, and why it is built this way. The customer-facing version of this story is the presentation page at the app's root (`app/page.tsx`).

## Live URLs

- Presentation: https://sites.sergiogordon.us
- App (dashboard): https://app.sites.sergiogordon.us/sign-in. Reviewers: click **Start a sandbox**, no passcode needed.
- Tenant sites: https://brazos-valley.sites.sergiogordon.us and https://cedar-creek.sites.sergiogordon.us
- Repo: https://github.com/sergiogordon/site-builder

Sites created from the dashboard are served by path at `https://sites.sergiogordon.us/s/<slug>` (no wildcard certificate yet; see limitations in the walkthrough).

## 1. Customer, problem, current stack

**Customer:** a local marketing agency that runs sites and lead gen for about 20 service businesses.

**Today:** one page builder or WordPress install per client, contact forms that email a shared inbox, Google Ads pointing at those pages, and every edit made by logging into each site.

**What it costs them:**

- A new client site takes days of copy, setup and DNS.
- Every change (a new service, a phone number, a seasonal promo) is a manual login per site.
- Quote requests sit in an inbox. A lead that waits a day is often a lost job, and the ad spend that bought it is wasted.
- Spam on the forms buries real leads.

**Boundary:**

- **Replace:** per-client hosting and page builders, with one multi-tenant Vercel app.
- **Connect:** the agency's CRM (system of record for leads) and the owner's email.
- **Stays outside:** domain registrars and DNS, Google Business Profile and Ads, the CRM itself.

## 2. Architecture

```mermaid
flowchart LR
  V[Visitor] -->|brazos-valley.<root> or own domain| P[proxy.ts]
  P -->|subdomain_ / domain_ key| GC[(Global Config)]
  P -.->|miss| DB
  P -->|rewrite /s/tenantId| S[Tenant site, use cache + cacheTag tenant:id]
  S --> DB[(Neon Postgres)]
  S --> Q[Quote form]
  Q -->|fetch + BotID| API[/api/quote/]
  API -->|start| W[Workflow: quoteFollowUp]
  W --> DB
  W -->|notify| OB[Owner inbox / Resend]
  W -->|OIDC token + Idempotency-Key| CRM[CRM mock on Cloudflare Workers]
  W -->|sleep, then nudge| OB
  A[Agency staff] --> D[Dashboard on app host]
  D -->|5 answers| AI[AI SDK via AI Gateway]
  AI -->|Zod-validated site JSON| DB
  D -->|Publish: updateTag tenant:id| S
  D -->|Mark contacted: resumeHook| W
  D -->|logo| B[(Blob)]
  D -->|add domain| SDK[Vercel SDK Domains]
```

### Visitor to tenant site

1. A request arrives for `brazos-valley.<root>` or a custom domain.
2. `proxy.ts` deletes any inbound `x-tenant-*` header, classifies the host (`lib/hosts.ts`), and resolves the tenant (`lib/routing.ts`): Global Config key `subdomain_<slug>` or `domain_<host>` first, then Postgres, memoized for 15 seconds per instance.
3. It rewrites to `/s/<tenantId>`. Unknown hosts rewrite to `/not-found` (a rewrite, so there's no redirect loop). Dashboard, sign-in and admin paths 404 on tenant hosts.
4. `app/s/[site]/page.tsx` reads the published version through `getPublishedSite()` (`lib/site-data.ts`), a `"use cache"` function tagged `tenant:<id>` and `site:<key>`. The footer shows when that cached copy was rendered, which makes cache behaviour visible in the demo.

### Onboarding

1. **New site** asks five questions: business name, trade, service area, main services, what makes them different (plus phone, hours and a color).
2. `draftSite()` (`lib/ai.ts`) calls `generateText` with `Output.object({ schema: SiteContentSchema })` through AI Gateway, with fallback models, a 25-second timeout, and tags `tenant:<id>` and `feature:onboarding` so Gateway usage shows AI cost per business.
3. If the model fails, times out, or returns something the schema rejects, a deterministic template (`templateContent()` in `lib/content.ts`) fills the draft from the answers. Onboarding never dead-ends, and the editor says which one you got.
4. The draft is saved as a `draft` version. The owner previews it at `/preview/<id>`, edits it in the content editor, and publishes.

### Publish

`saveContent()` in `lib/actions.ts` validates the edited content with the same Zod schema, archives the old published version, publishes the new one, and calls `updateTag()` for that tenant's tags only. Other tenants keep serving their cached copy. The dashboard footer timestamp on each site shows it.

### Quote request (the durable part)

`app/api/quote/route.ts`:

1. `checkBotId()`. A bot verdict is logged to `bot_blocks` and gets a 403.
2. Zod validation and a honeypot field (bots that fill it get a fake success and a `bot_blocks` row).
3. Insert the quote, log `received`, `start(quoteFollowUp, [id])`, store the run id.

`workflows/quote-follow-up.ts` (`"use workflow"`), each piece a `"use step"`:

1. **Notify the owner.** Writes to `outbox` with a unique `(quote_id, kind)` key, so a retried step can't send twice. Delivers by Resend if configured, otherwise the in-app owner inbox.
2. **Sync to the CRM.** `pushLeadToCrm()` (`lib/crm.ts`) sends the lead with the quote id as `Idempotency-Key`. 5xx and 429 become `RetryableError` with backoff (15s, 30s, 60s, 120s, honouring `Retry-After`), up to 8 attempts; other 4xx are fatal for that step and the lead is marked `CRM failed` (it is still in Postgres and the dashboard).
3. **Wait** for whichever comes first: the owner pressing **Mark contacted** (`resumeHook` on token `quote:<id>:contacted`) or the follow-up window (`sleep`). The sleep costs nothing whether it is 2 minutes or 24 hours.
4. **Window passed:** mark overdue and send one nudge. Wait three more windows, then close as stale.

Every step writes a `lead_events` row, which is the timeline on the Leads tab.

### The external system

`crm-mock/worker.js` runs on Cloudflare Workers, outside Vercel, with KV storage. It verifies the caller's Vercel OIDC token against Vercel's public JWKS (issuer, audience, expiry, and `project_id` of this project), so there is no shared secret to store, rotate or leak. It supports an outage switch (the dashboard's **Simulate outage** button) that returns 503 with `Retry-After`, so the workflow's retries can be shown live. Its public page lists received leads with names and phones masked.

### Custom domains

`lib/domains.ts` adds the hostname to the Vercel project (`projects.addProjectDomain`), then checks `domains.getDomainConfig` and only calls it live when `misconfigured` is false. The Domain tab shows the exact records (A `76.76.21.21` for an apex, CNAME `cname.vercel-dns.com` otherwise). Without a Vercel API token in the environment it falls back to checking public DNS over DoH and says so.

## 3. Data model (`lib/schema.ts`)

- `tenants`: slug, business name, trade, area, phone, hours, accent, logo, org, follow-up minutes
- `site_versions`: content JSON, status (draft, published, archived), source (ai, template, edit, seed)
- `domains`: hostname, kind, verified
- `quote_requests`: contact fields, status (new, overdue, contacted, stale), CRM status and id, workflow run id
- `lead_events`: the per-lead timeline
- `outbox`: owner notifications, unique per quote and kind
- `ai_generations`: model, latency, tokens, success, for the per-org daily cap and cost view
- `bot_blocks`: what BotID and the honeypot stopped

Postgres is the source of truth. Global Config holds only `subdomain_<slug>` / `domain_<host>` → `{ id }`.

## 4. Code layout

| Path | What's there |
| --- | --- |
| `proxy.ts` | Host routing, header stripping, rewrites |
| `lib/hosts.ts` | Root/app/tenant/custom host classification, URL helpers |
| `lib/routing.ts` | Global Config lookup with database fallback; Global Config writes |
| `lib/site-data.ts` | Cached published-site reads and cache tags |
| `lib/ai.ts` | AI drafting, fallbacks, daily cap, generation log |
| `lib/content.ts` | Zod schemas for answers and site content, template fallback, accents |
| `lib/actions.ts` | All dashboard server actions (sign-in, create, edit, publish, settings, logo, contacted, domains, CRM outage) |
| `lib/auth.ts` | Signed session cookie, demo agency and sandbox orgs, tenant ownership checks |
| `lib/crm.ts` | CRM client (OIDC auth, idempotency, retry classification) |
| `lib/notify.ts`, `lib/leads.ts` | Outbox and lead events |
| `workflows/quote-follow-up.ts` | The follow-up workflow |
| `app/api/quote`, `app/api/blob` | Quote intake; Blob upload tokens |
| `app/dashboard/**` | Dashboard pages and client components |
| `components/site-view.tsx` | The tenant site theme |
| `crm-mock/` | The external CRM |

## 5. Decisions and tradeoffs

- **One shared app, not a project per client.** Clients differ only in content and branding. Project-per-client fits when a customer needs its own code or release cycle.
- **Global Config plus Postgres, not one or the other.** Global Config keeps routing reads off the database; the cost is two copies, so Postgres stays authoritative and Global Config is written on publish and domain changes. Writing it needs a Vercel API token; without one, routing falls back to Postgres (memoized) and still works.
- **Routing identifies, it doesn't authorize.** Every dashboard read and write takes the organization from the signed session and checks the tenant belongs to it (`tenantForSession`). Inbound tenant headers are stripped.
- **Auth on the app host only.** The session cookie is host-only, so tenant sites never see it.
- **Workflow instead of a queue plus cron.** Durable sleep, per-step retries and resume-on-hook without a hand-built state machine. The quote id is the idempotency key for the CRM and the outbox.
- **OIDC to the CRM instead of an API key.** The token is minted per deployment, expires on its own and names this project, so the CRM can check who's calling without a secret either side has to store.
- **AI drafts, people publish.** Schema-validated output, nothing goes live without review, the prompt forbids invented licenses, prices, guarantees and contact details, a template fallback, and a daily cap per organization.
- **BotID through `fetch`.** BotID doesn't cover native HTML form posts, so the quote form submits with `fetch`.
- **Demo sign-in instead of Clerk.** A signed cookie with two kinds of organization: the demo agency (passcode) and throwaway sandboxes. The session boundary is one module, so Clerk Organizations can replace it without touching pages.
- **Follow-up window is read when a lead arrives.** Changing it in Settings affects new leads, not ones already waiting, which is what an agency would expect.

## 6. Rollout plan

1. **Preview:** every branch gets a Preview Deployment; validate with the two demo tenants.
2. **Shadow:** one real client on a subdomain while their old site stays live; leads go to both inbox and CRM.
3. **Canary:** point that client's domain at Vercel. Rollback is repointing DNS or removing the domain; leads are never lost because they also land in the CRM.
4. **Cutover** the remaining clients in batches of five.

## 7. Success measures

- **Business:** new client site live in under an hour; every lead contacted within the follow-up window; zero lost leads; spam blocked.
- **Technical:** cached tenant pages (render time stays fixed across requests), publish refreshes one tenant only, CRM sync survives an outage, AI cost per site visible in Gateway.

The presentation page shows the demo's own numbers from the database and labels pilot targets separately.

## 8. Limitations and risks

- One theme with accent colors; no billing; no per-tenant analytics (Web Analytics filters don't include hostname, so it would need custom events).
- Demo sign-in, not Clerk.
- The Firewall rate-limit rule for `POST /api/quote` (10 per IP per minute) is applied on the Vercel project (10 requests per IP per 60 s, then 429), alongside BotID and the honeypot.
- Global Config writes need a Vercel API token that this deployment doesn't hold, so new sites route through the database fallback.
- There is no wildcard certificate for `*.sites.sergiogordon.us` (DNS is on Cloudflare and no Vercel API token is set), so sites created from the dashboard are shown and linked by path (`/s/<slug>` on the root domain). Only the two demo businesses have their own subdomains. A wildcard needs `_acme-challenge` delegation to Vercel.
- The CRM mock is a stand-in for a real CRM's API; field mapping for a specific CRM is not built.
- Owner email goes to an in-app inbox unless Resend is configured.
- Tenant subdomains should share a root domain on the Public Suffix List before production, so they can't set cookies for each other.

## 9. Tooling and how AI output was validated

- Built with Claude Code as the coding agent, checked against the installed Next.js 16.5 docs in `node_modules/next/dist/docs` and Vercel's docs.
- Every model response is parsed with the same Zod schema the editor uses; anything that fails falls back to the template.
- The prompt forbids invented facts and contact details; contact details come only from the owner's records.
- Fixed onboarding inputs (the two "Fill with an example business" buttons) were run through the wizard and read by hand.
- `AI_FORCE_FALLBACK=1` exercises the template path.


## Reviewer runbook

1. Start a **sandbox**, click **Fill with an example business**, then draft. Read the model/template label before clicking Publish.
2. Open the new site at `/s/<slug>`. Change the headline in the editor and publish again. Check that another seeded site's content is unchanged.
3. On the new site, send **one sample quote**. The server supplies the fictional contact, and the demo never sends outbound email. Look for the lead in **Leads**, then match the CRM receipt ID when sync finishes.
4. With the default sandbox timer (two minutes), wait for Overdue, then select Mark contacted. The in-app timeline is the source of truth for what happened in that run.

**Failure rehearsal:** The shared CRM outage switch is off by default. Use it only with a dedicated mock set up for a private rehearsal. The Workers KV mock uses a stable quote key for sequential retries, but its read-before-write is not a transactional guarantee for simultaneous deliveries. A production CRM should enforce uniqueness atomically. No claim of zero data loss: a saved quote can still need a replay if the Workflow fails to start or exhausts its CRM retries.


### Presentation versus business data

The showcase illustrates two intentionally different storefronts, not a different deploy per tenant. The existing editable site content stays in Postgres, while a small, deterministic trade selector chooses the storefront layout and helper copy. Roofing and electrical have visual treatments for the canned AI onboarding examples; the generic pattern covers other trades. Photos are illustrative static WebP assets, not model-generated at request time. Reviewers can inspect the real generated-draft status and the clearly labeled template fallback.

Service links jump to the quote area and preselect only a listed service. Review is a browser step; the original BotID check, published-tenant lookup, synthetic contact fixture, Workflow handoff and CRM receipt still run on the server. The request reference on the website is not a CRM receipt; find the latter in the Leads timeline and CRM mock.
