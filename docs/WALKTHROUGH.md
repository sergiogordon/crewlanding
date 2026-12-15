# Walkthrough

How CrewLanding is put together, where things live, and why. The presentation is the [public deck](https://crewlanding.sergiogordon.us/deck), served from [`public/deck.html`](../public/deck.html).

## 1. Customer, problem, current stack

**Customer:** a landscaping business in Godley, Texas, and the small agency (me) that runs its website and lead generation. The public assessment follows the landscaping crew. The shared storefront code can serve other trades.

**Today:** a page-builder site per client, a contact form that emails an inbox, ads pointing at the form, and estimates built by hand: visit the property, measure, price against the supply yard's list, type it up.

**What it costs:**

- The first real reply to a lead takes days. Whoever answers first usually wins the job.
- A site visit is spent before anyone knows whether the homeowner is serious.
- Leads that arrive in the evening wait until someone checks the inbox.
- Every new client site is another stack to set up and log into.

**Boundary:**

- **Replace:** per-client page builders and the inbox-only lead process, with one multi-tenant Vercel app.
- **Connect:** the supplier's price list, as a per-business cost sheet. Leads are saved in Postgres.
- **Stays outside:** the site visit and the fixed final price, registrars and DNS, Google Business Profile and ads.

## 2. Architecture

[Open the interactive request map](https://crewlanding.sergiogordon.us/walkthrough.html) for clickable stages and expandable source excerpts. The route links here and in the map open GitHub source, not live endpoints.

| Stage | Open the code |
| --- | --- |
| 01 · Upload the photo | [`POST /api/quote/upload`](../app/api/quote/upload/route.ts) |
| 02 · Save the approved quote | [`POST /api/eve/actions`](../app/api/eve/actions/route.ts) → [submitQuote](../lib/quotes/submit.ts) |
| 03 · Run the workflow | [`quoteFollowUp()`](../workflows/quote-follow-up.ts) |
| 04 · Show the estimate | [`GET /api/estimate/:token`](../app/api/estimate/%5Btoken%5D/route.ts) |
| 05 · Revise the image | [`GET / POST …/revisions`](../app/api/estimate/%5Btoken%5D/revisions/route.ts) |

```mermaid
flowchart TD
  A["Design with Eve"] -->|scope and optional concept preview| V["update_design / render_concept"]
  A -->|homeowner approves submit_quote| T["POST /api/eve/actions"]
  F["Other storefronts: quote form"] --> Q["POST /api/quote"]
  T --> S["submitQuote"]
  Q --> S
  S -->|save lead before workflow starts| DB[(Neon Postgres)]
  S -->|start| W["Workflow: scope → price → render"]
  W -->|save priced estimate| DB
  W -->|save concept images| B[(Vercel Blob)]
  S -->|return estimate link| E[Estimate page]
  E -->|poll for progress and price| API["GET /api/estimate/:token"]
  API --> DB
  E -->|visual-only edit| R[Saved concept revisions]
```

### The lead and estimate run

Start with [Design with Eve](#design-with-eve) for the conversational flow. The public Brazos Valley storefront starts in Eve. The form route for other storefronts also uses [submitQuote](../lib/quotes/submit.ts). The [owner steps](../workflows/steps/owner.ts) track callback timing independently of rendering.

1. **Gather design intent.** [Eve](../agent/instructions/designer.ts) uses [update_design](../agent/tools/update_design.ts) to store the current design. Code calculates the range and marks off-sheet allowances as provisional.
2. **Approve, save, and start.** [submit_quote](../agent/tools/submit_quote.ts) asks the homeowner to approve. [The Eve actions route](../app/api/eve/actions/route.ts) calls [submitQuote](../lib/quotes/submit.ts), which saves the lead and attaches photos before starting [the workflow](../workflows/quote-follow-up.ts). A workflow startup failure leaves the lead available for the crew.
3. **Scope.** With a valid saved concierge design, [the workflow reuses that design and its pricing inputs](../workflows/steps/estimate.ts). Otherwise, [`readAndScope()`](../lib/estimate/ai.ts) uses notes and up to three photos. The model sees allowed items and units, not prices, and returns quantities and assumptions or falls back to a template.
4. **Price, then render.** [`priceScope()`](../lib/pricing/pricing.ts) applies the saved cost sheet. Material is quantity × unit cost × (1 + markup); labor is quantity × minutes per unit ÷ 60 × crew rate. The workflow persists pricing before rendering. A skipped image doesn’t erase the estimate.
5. **Show progress and allow edits.** The [estimate page](../components/estimate/estimate-live.tsx) polls its status endpoint every 1.5 seconds while the work is in progress. The price can appear while the concept is still drawing.
6. **Follow up when enabled.** The contact hook and callback timer run alongside estimation. The owner can mark a lead contacted; the workflow may mark an unanswered lead overdue, nudge the owner, and eventually mark it stale. This timer path is not part of the public demo.

### Workflow: what happens when a step fails?

- [Quote startup](../lib/quotes/submit.ts): saving the lead happens first. A failed start stops the customer’s wait, but there’s still a lead for the crew to follow up on.
- [Durable estimate steps](../workflows/quote-follow-up.ts): scope → price → render → send. Separate steps keep a failed image from redoing completed pricing or scoping. The demo shows the result on-screen, not by customer email.
- [Render failure](../workflows/steps/render.ts): a failed concept is recorded as skipped. The saved price remains available.

### Revisions: what changes, and what stays fixed?

1. [GET revisions](../app/api/estimate/%5Btoken%5D/revisions/route.ts) loads the version library for the estimate token.
2. [POST revisions](../app/api/estimate/%5Btoken%5D/revisions/route.ts) takes the selected rendering, edit instructions, and optional model. It resolves the source within that estimate and reserves an edit before making the model call.
3. [Image edit](../lib/rendering/concept-render.ts) saves a new version; the previous rendering and the estimate’s line items and price remain unchanged.
4. [Compare baselines](../lib/rendering/concept-comparison.ts): switch between the immediate source rendering and the original photo for that lineage. That changes the slider only, not the source of the next edit.


Vercel OIDC is separate from lead handling: the [Eve channel](../agent/channels/eve.ts) accepts it for service-to-service authentication, and [AI Gateway availability](../lib/estimate/ai.ts) supports Vercel-provided identity. The homeowner’s browser uses a short-lived token.

### Design with Eve

The "Design with Eve" button on the storefront opens a chat that runs the full flow: what the homeowner wants, a photo, a concept on that photo, and an estimate, then a new estimate whenever the design changes. Eve takes actions, but every number and every side effect stays in code the business controls.

1. The popup asks for a token with signed `surface`, `tenant` and `visitor` claims. An HTTP-only cookie keeps the popup's identity stable across token renewals. [Popup token](../app/api/concierge/token/route.ts)
2. [Popup scope](../agent/lib/popup.ts): tools and [instructions](../agent/instructions/designer.ts) appear only when those claims are present, and the design lives in per-session Eve state.
3. [update_design](../agent/tools/update_design.ts): the model sends a patch (black mulch, roses, 400 sq ft). Code prices the design using `priceDesign`. The saved estimate uses the same pricing engine and design-derived cost sheet snapshot.
4. [render_concept](../agent/tools/render_concept.ts) and [submit_quote](../agent/tools/submit_quote.ts): the agent runs as its own service, so these call [/api/eve/actions](../app/api/eve/actions/route.ts) with a two-minute token. That route uses the same render path as the studio and the same [quote path](../lib/quotes/submit.ts) as the form: lead saved, workflow started.
5. `submit_quote` waits for the homeowner to press **Yes, send it**. Repeating the same design, photos and note returns the same estimate. A changed request produces a new estimate with its own references to the homeowner's uploaded photos.

Protected Vercel previews can use the agent's runtime OIDC identity when the app callback targets the same deployment. An explicitly configured automation bypass secret takes precedence.

### Tenant sites and publishing

`proxy.ts` strips inbound `x-tenant-*` headers, classifies the host (`lib/hosts.ts`), resolves the tenant (Global Config, then Postgres) and rewrites to `/s/<tenantId>`. `getPublishedSite()` is a `"use cache"` function tagged `tenant:<id>`. Publish calls `updateTag()` for that tenant only; the footer's "rendered" timestamp shows which sites refreshed.

One component tree renders every storefront (`components/site/storefront.tsx`). The trade selects a theme through `[data-theme]` CSS variables in `app/globals.css` and a hero layout. The model writes copy, never layout.

## 3. Data model (`lib/schema.ts`)

- `tenants`: business facts, org, follow-up window, crew rate, markup, supplier name, and `featured` (the lead whose photo and rendering fill the hero slider)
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

- **The model never prices.** It chooses from the owner's SKUs; code does the arithmetic. The form path uses the business’s cost sheet. The Eve pilot uses a bundled demo rate card; the approved request saves a snapshot of the pricing inputs.
- **A range, not a fixed price.** Photos hide soil, slope and access. The estimate is a first pass that earns the site visit.
- **Workflow instead of a queue plus cron.** Durable sleep, per-step retries and resume-on-hook without a hand-built state machine. Each AI step is its own step so a failed rendering never re-runs (or re-bills) the vision call.
- **Nano Banana 3 for renderings, Gemini Flash models as fallbacks.** The [shared renderer](../lib/estimate/ai.ts) sends the source photo and edit instructions through AI Gateway with the AI SDK's `generateText` and reads the resulting image from `files`. The initial concept and revisions share this default; scope and pricing are unchanged. Model availability depends on the project's routing and data policies. The quote form can accept a model selection, and the saved estimate exposes model selection for photo revisions. Eve’s initial preview tool uses the configured default. An explicit choice never silently switches models; the estimate remains available if the selected editor cannot render.
- **Photos are resized in the browser; videos become three still frames.** Small uploads on a weak signal, small model input, and video never leaves the device.
- **One shared app, not a project per client.** Clients differ in content, theme and cost sheet, not code.
- **Optional contact in the public demo.** The two seeded showcase tenants let visitors leave contact fields blank, and demo submissions never send outbound email. Other tenants validate required contact fields. See [the contact rules](../lib/contact.ts).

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
- Hosted uploads and renderings are public to anyone with the Blob URL. Use sample photos and fictional contact information in the demo. Before accepting real leads, use private storage, authorize access before issuing short-lived links, and set a retention policy.
- The estimate page is protected only by its unguessable token.
- The cost sheet is edited by hand; there is no supplier price feed.
- No sign-in or owner workspace in the demo. No billing. No per-tenant analytics.
- New sites are served by path (`/s/<slug>`); only the two demo businesses have subdomains (no wildcard certificate).

## 8. Tooling and how AI output was validated

- Built with AI coding agents (Claude Code, and Codex for an earlier design pass), checked against the installed Next.js 16.5, AI SDK 7 and Workflow docs in `node_modules`.
- Every model response is parsed with a Zod schema; the scope schema's SKU field is an enum of the tenant's own cost sheet, so the model cannot return an item that doesn't exist.
- Pricing is deterministic code with no model in the loop.
- `AI_FORCE_FALLBACK=1` exercises the template paths.
- Verified locally in a browser: quote with sample photos to estimate, streamed onboarding to publish, cost sheet edit.
