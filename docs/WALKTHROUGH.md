# Walkthrough

How CrewLanding is put together, where things live, and why. The presentation is the [public deck](https://crewlanding.sergiogordon.us/deck), served from [`public/deck.html`](../public/deck.html).

## 1. Customer, problem, current stack

**Customer:** a landscaping business in Godley, Texas, and the small agency (me) that runs its website and lead generation. The same agency model covers other local trades, which is why the platform is multi-tenant.

**Today:** a page-builder site per client, a contact form that emails an inbox, ads pointing at the form, and estimates built by hand: visit the property, measure, price against the supply yard's list, type it up.

**What it costs:**

- The first real reply to a lead takes days. Whoever answers first usually wins the job.
- A site visit is spent before anyone knows whether the homeowner is serious.
- Leads that arrive in the evening wait until someone checks the inbox.
- Every new client site is another stack to set up and log into.

**Boundary:**

- **Replace:** per-client page builders and the inbox-only lead process, with one multi-tenant Vercel app.
- **Connect:** the supplier's price list, as a per-business cost sheet. Leads are saved in Postgres and shown in the business's own dashboard.
- **Stays outside:** the site visit and the fixed final price, registrars and DNS, Google Business Profile and ads.

## 2. Architecture

```mermaid
flowchart TD
  P["Services → Photos → Design"] <-->|conversation and brief| V[Vercel Eve]
  P -->|homeowner submits| Q["POST /api/quote"]
  Q -->|save lead before workflow starts| DB[(Neon Postgres)]
  DB --> D[CrewLanding Leads dashboard]
  Q -->|start| W["Workflow: scope → price → render"]
  W -->|save priced estimate| DB
  W -->|save concept images| B[(Vercel Blob)]
  Q -->|return estimate link| E[Estimate page]
  E -->|poll for progress and price| API["GET /api/estimate/:token"]
  API --> DB
  E -->|visual-only edit| R[Saved concept revisions]
```

### The lead and estimate run

1. **Gather design intent.** In [Services → Photos → Design](../components/quote/quote-intake.tsx), Eve asks follow-up questions. The [planner](../components/quote/planner-concierge.tsx) uses `update_project_brief` to capture intent and combines the internal summary with the visitor’s notes. Eve neither submits the form nor sets the price.
2. **Save and start.** The homeowner submits the quote. [`POST /api/quote`](../app/api/quote/route.ts) validates it with BotID and the form schema, saves the lead in Postgres, attaches the photos, then starts [the Workflow run](../workflows/quote-follow-up.ts). The lead is already available to the [CrewLanding dashboard](../lib/lead-feed.ts) if starting the workflow fails. There’s no external CRM handoff in the assessment.
3. **Scope.** [`readAndScope()`](../lib/estimate/ai.ts) uses the note and up to three photos. The model sees allowed SKUs, units and item descriptions, not prices, and returns a typed scope with quantities and assumptions.
4. **Price, then render.** [`priceScope()`](../lib/estimate/pricing.ts) prices each line from the cost-sheet snapshot. Materials use quantity × unit cost × (1 + markup); labor uses quantity × minutes per unit ÷ 60 × crew rate. The workflow saves pricing before drawing concepts in parallel. A failed rendering is skipped and doesn’t remove the priced estimate.
5. **Show progress and allow edits.** The [estimate page](../components/estimate/estimate-live.tsx) polls its status endpoint and can show the price range during rendering and the line items when the estimate is ready. A [visual revision](../app/api/estimate/%5Btoken%5D/revisions/route.ts) edits the selected concept image and saves a version. It leaves the itemized price unchanged. The public demo shows the estimate on-screen and never sends a customer email.
6. **Follow up when enabled.** This runs alongside the estimate, not after rendering. The owner can mark the lead contacted in the dashboard. If the configured window elapses first, the workflow marks it overdue and nudges the owner, then can close it as stale. The workflow records lead events in Postgres for the dashboard timeline.

Vercel OIDC is separate from lead handling: the [Eve channel](../agent/channels/eve.ts) accepts it for service-to-service authentication, and [AI Gateway availability](../lib/estimate/ai.ts) supports Vercel-provided identity. The homeowner’s planner uses a short-lived token instead.

### Onboarding (`app/api/draft/route.ts`)

`beginSite` creates the business, then `/api/draft` calls `streamText` with `Output.object({ schema: SiteContentSchema })` and the browser renders the partial object with `useObject` as fields arrive. On finish the server validates the JSON with the same schema and saves the draft; anything invalid, or a model error, becomes the template draft. `finishSite` guarantees a draft exists before the editor opens.

### Tenant sites and publishing

`proxy.ts` strips inbound `x-tenant-*` headers, classifies the host (`lib/hosts.ts`), resolves the tenant (Global Config, then Postgres) and rewrites to `/s/<tenantId>`. `getPublishedSite()` is a `"use cache"` function tagged `tenant:<id>`. Publish calls `updateTag()` for that tenant only; the footer's "rendered" timestamp shows which sites refreshed.

One component tree renders every storefront (`components/site/storefront.tsx`). The trade selects a theme through `[data-theme]` CSS variables in `app/globals.css` and a hero layout. The model writes copy, never layout.

## 3. Data model (`lib/schema.ts`)

- `tenants`: business facts, org, follow-up window, crew rate, markup, supplier name, and `featured` (the lead whose photo and rendering fill the hero slider, set with **Feature on site** in the dashboard)
- `site_versions`: content JSON, status (draft, published, archived), source (ai, template, manual, seed)
- `cost_items`: per tenant: sku, name, category, unit, unit cost, labor minutes
- `quote_requests`: contact, service, message, status, estimate status, public token, workflow run id
- `media`: photos and renderings (Blob URL, or bytes in Postgres for local dev)
- `estimates`: the model's draft scope, the computed pricing, which models ran
- `lead_events`: the per-lead timeline
- `outbox`: notifications, unique per quote and kind
- `ai_generations`, `bot_blocks`, `domains`

Postgres is the source of truth. The schema is applied idempotently on first query, and new columns are added with `add column if not exists`.

## 4. Decisions and tradeoffs

- **The model never prices.** It chooses from the owner's SKUs; code does the arithmetic. An owner can defend every dollar, and changing a supplier price changes the next estimate without touching a prompt.
- **A range, not a fixed price.** Photos hide soil, slope and access. The estimate is a first pass that earns the site visit.
- **Workflow instead of a queue plus cron.** Durable sleep, per-step retries and resume-on-hook without a hand-built state machine. Each AI step is its own step so a failed rendering never re-runs (or re-bills) the vision call.
- **Nano Banana 3 for renderings, Gemini Flash models as fallbacks.** The [shared renderer](../lib/estimate/ai.ts) sends the source photo and edit instructions through AI Gateway with the AI SDK's `generateText` and reads the resulting image from `files`. The initial concept and revisions share this default; scope and pricing are unchanged. Model availability depends on the project's routing and data policies. In the Brazos Valley demo, **Advanced settings** lets you choose a model for a new estimate with photos or for a saved concept revision. An explicit choice never silently switches models; the estimate remains available if the selected editor cannot render.
- **Photos are resized in the browser; videos become three still frames.** Small uploads on a weak signal, small model input, and video never leaves the device.
- **One shared app, not a project per client.** Clients differ in content, theme and cost sheet, not code.
- **Routing identifies, it doesn't authorize.** Every dashboard read and write takes the org from the signed session (`tenantForSession`).
- **Optional contact in the public demo.** The two seeded showcase tenants let visitors leave contact fields blank, and demo submissions never send outbound email. Other tenants validate required contact fields. See [the contact rules](../lib/contact.ts).
- **Demo sign-in instead of an identity provider.** The session boundary is one module (`lib/auth.ts`).

## 5. Rollout plan

1. **Preview:** every branch gets a Preview Deployment; validate with the two demo businesses.
2. **Shadow:** run the new form beside the current site. Estimates go to the owner only, who grades scope and price.
3. **Canary:** open one service to real customers. Holding high-value estimates for owner approval is a proposed rollout control, not implemented in the assessment.
4. **Cut over:** point the domain at Vercel; add further clients in batches.
5. **Roll back:** repoint DNS. Every lead was saved in Postgres throughout.

## 6. Success measures

- **Pilot targets, not measured results:** a first estimate in under five minutes and a human callback in under one hour after the estimate. Also track saved leads and the estimate-to-site-visit rate.
- **Technical:** estimate still sent when a model is slow or down; exactly one lead per submission after retries; publish refreshes one tenant only; AI cost per tenant visible in Gateway tags.

The [deck](https://crewlanding.sergiogordon.us/deck) presents these as pilot targets, not guarantees. The callback target is a measure of the crew’s response, not a promise that the demo places a call.

## 7. Limitations and risks

- Estimates are first-pass ranges from photos; quantities are a model's judgment. There is no owner-approval hold for large jobs yet (planned for the canary).
- Renderings are concepts, not plans, and image models can change things they were told to leave alone.
- Photos are stored at unguessable public Blob URLs. A production build should use private storage with signed URLs and a retention policy.
- The estimate page is protected only by its unguessable token.
- The cost sheet is edited by hand; there is no supplier price feed.
- Demo sign-in, not an identity provider. No billing. No per-tenant analytics.
- New sites are served by path (`/s/<slug>`); only the two demo businesses have subdomains (no wildcard certificate).

## 8. Tooling and how AI output was validated

- Built with AI coding agents (Claude Code, and Codex for an earlier design pass), checked against the installed Next.js 16.5, AI SDK 7 and Workflow docs in `node_modules`.
- Every model response is parsed with a Zod schema; the scope schema's SKU field is an enum of the tenant's own cost sheet, so the model cannot return an item that doesn't exist.
- Pricing is deterministic code with no model in the loop.
- `AI_FORCE_FALLBACK=1` exercises the template paths.
- Verified locally in a browser: quote with sample photos to estimate, streamed onboarding to publish, cost sheet edit.
