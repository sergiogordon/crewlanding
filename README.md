# CrewLanding

**From a yard photo to a first estimate.** CrewLanding gives landscaping crews a branded site where homeowners can describe a project, get an itemized estimate, and see a concept based on their photo. The model proposes the scope. Code applies the crew’s rates. The crew confirms the final price on site.

Built for the Vercel Solutions Architect take-home, inspired by a conversation with a landscaping owner in Godley, Texas who wanted to take on more jobs without spending more evenings writing estimates.

**[Try the live landscaping demo](https://brazos-valley.crewlanding.sergiogordon.us/#eve)** · **[View the presentation deck](https://crewlanding.sergiogordon.us/deck)**

The demo and deck were verified against [production commit `7553e75`](https://github.com/sergiogordon/crewlanding/tree/7553e75cfa76bfc9a56cb2e0f17ff5878aa98503) on December 15, 2026.

## Try the demo

1. Open **Design with Eve** and select a sample yard. If you upload your own image, use a non-sensitive photo: the demo stores uploads at URLs anyone with the link can open.
2. Ask for “black mulch, roses and a low stone border.” Eve updates the scope and code calculates the price range. Ask to see the design on your photo.
3. Change the design to recalculate the estimate. Use **Edit image** for a visual revision that leaves pricing alone.
4. Ask for a quote and approve it. Open the estimate to see the priced lines and concept. The crew confirms the final scope on site.

## Follow a quote through the code

| Step | Where to start |
| --- | --- |
| 1. Gather design intent | [Eve instructions](agent/instructions/designer.ts) define the conversation. [update_design](agent/tools/update_design.ts) updates the session design and returns the estimate range. |
| 2. Preview the design | [render_concept](agent/tools/render_concept.ts) asks the app to draw the current design on the homeowner’s photo. |
| 3. Approve and save | [submit_quote](agent/tools/submit_quote.ts) asks for approval. The [Eve actions route](app/api/eve/actions/route.ts) calls [submitQuote](lib/quotes/submit.ts) to save the lead and start Workflow. |
| 4. Scope, price, render, deliver | [quote-follow-up.ts](workflows/quote-follow-up.ts) runs the [estimate](workflows/steps/estimate.ts), [rendering](workflows/steps/render.ts), and [owner follow-up](workflows/steps/owner.ts) steps. The price is saved before rendering. |
| 5. Show the result | The [estimate page](components/estimate/estimate-live.tsx) reads progress from the [estimate API](app/api/estimate/%5Btoken%5D/route.ts). Visual edits preserve the priced scope. |

The model interprets what the homeowner wants. [Pricing code](lib/pricing/pricing.ts) applies the cost sheet. Off-sheet requests appear as provisional allowances marked with an asterisk. The crew confirms materials, measurements, and final pricing on site.

| Folder | Responsibility |
| --- | --- |
| [agent/](agent/) | Model configuration, channel, instructions, and tools |
| [lib/design/](lib/design/) | Design state, validation, and scope mapping |
| [lib/pricing/](lib/pricing/) | Cost sheets and deterministic pricing |
| [lib/rendering/](lib/rendering/) | Concept generation, media, and revision history |
| [lib/quotes/](lib/quotes/) | Quote submission, service selection, and duplicate protection |
| [lib/estimate/](lib/estimate/) | AI-assisted scoping and the estimate read model |
| [workflows/](workflows/) | Durable orchestration and step implementations |

## How it works

| Layer | What it does |
| --- | --- |
| Next.js on Vercel | Serves the Brazos Valley storefront, design workspace, and live estimate page where homeowners can compare and revise renderings. |
| Vercel Eve | The design workspace uses three [tools](agent/tools) to update a design, render it and submit an approved quote. |
| Vercel Workflow | Runs the estimate in durable steps so a homeowner can follow progress without keeping the form open. |
| AI SDK and AI Gateway | Help scope work from photos and text and produce concept renderings. A deterministic pricing engine uses the crew’s cost sheet. |
| Vercel Blob and Neon Postgres | Blob stores photos and renderings. Postgres holds leads, estimates, and revision history. |
| BotID | Helps protect the public quote form from automated submissions. |

The assessment shows one crew. Vercel Global Config supports routing additional storefronts. For more detail, see the [designer concierge](docs/CONCIERGE.md) or the [interactive request map](https://crewlanding.sergiogordon.us/walkthrough.html).

## Run locally

Use Node.js 24 and pnpm.

```bash
git clone https://github.com/sergiogordon/crewlanding.git
cd crewlanding
pnpm install
cp .env.example .env.local
EVE_DISABLED=1 AI_FORCE_FALLBACK=1 pnpm dev
```

Open [the local landscaping demo](http://localhost:3000/s/brazos-valley). The default local database is embedded PGlite. The command above uses labeled template fallbacks so you can explore without Gateway credentials. See [`.env.example`](.env.example) for live integrations. Run `pnpm typecheck`, `pnpm test`, and `node --test tests/*.test.mjs` for local checks. With Eve disabled, open [the sample estimate](http://localhost:3000/sample-estimate) to walk through the result. For the complete Eve experience, use the hosted demo or configure the agent and AI Gateway locally.

## Demo boundaries

- The hosted workflow, pricing engine, and image generation are real. The demo business, contact records, and prices are examples. The public demo does not send customer email. Use sample photos and fictional contact information only.
- Renderings are concepts, not construction plans. The crew confirms scope and final pricing on site.
- The pilot targets a first estimate in under five minutes and a human callback in under one hour after the estimate. These are targets, not measured results or guarantees. Holding high-value estimates for owner approval is a proposed rollout control, not a live demo feature.
- Bundled sample-house image: [“1950s Ranch-style House California” by Mcheath](https://commons.wikimedia.org/wiki/File:1950s_Ranch-style_House_California.jpg), public domain.
