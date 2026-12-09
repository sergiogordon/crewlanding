# CrewLanding

**From a yard photo to a first estimate.** CrewLanding gives landscaping crews a branded site where homeowners can describe a project, get an itemized estimate, and see a concept based on their photo. The model proposes the scope. Code applies the crew’s rates. The crew confirms the final price on site.

Built for the Vercel Solutions Architect take-home, inspired by a conversation with a landscaping owner in Godley, Texas who wanted to take on more jobs without spending more evenings writing estimates.

**[Try the live landscaping demo](https://brazos-valley.crewlanding.sergiogordon.us/#quote)** · **[View the presentation deck](https://crewlanding.sergiogordon.us/deck)** · **[Browse the code running in the demo](https://github.com/sergiogordon/crewlanding/tree/3831a0007288c2baf7a9e7c31ecf1c6986a8b021)**

## Try the demo

1. Open the **Brazos Valley Landscaping** demo. Follow **Services → Photos → Design**: pick one or more services, choose a traditional or modern example yard (or upload your own), and answer the designer’s questions or type your own idea. No personal photo or contact details are needed.
2. Select **Generate my concept & estimate** to submit the quote. The workflow scopes the job and calculates the itemized estimate before rendering a concept. The estimate page polls for updates, showing the price range during rendering and line items with the before/after comparison once ready.
3. Select **Revise this design**. Try “Add a low, light-gray stone border around the flower bed.” The edit starts from the selected rendering, and earlier versions stay available to compare. Revising a concept does not change the price.
4. Select **Start new estimate** to try a different yard.

## How it works

| Layer | What it does |
| --- | --- |
| Next.js on Vercel | Serves the Brazos Valley storefront, quote form, and live estimate page where homeowners can compare and revise renderings. |
| Vercel Eve | Guides the homeowner through design choices in the quote form and uses `update_project_brief` to keep an internal brief. The homeowner, not Eve, starts the estimate by submitting the form. The storefront's "Ask Eve" popup runs the whole flow in chat: Eve changes the design (code re-prices it), draws it on the homeowner's photo, and sends the quote once they approve. |
| Vercel Workflow | Runs the estimate in durable steps so a homeowner can follow progress without keeping the form open. |
| AI SDK and AI Gateway | Help scope work from photos and text and produce concept renderings. A deterministic pricing engine uses the crew’s cost sheet. |
| Vercel Blob and Neon Postgres | Blob stores photos and renderings. Postgres holds leads, estimates, and revision history; CrewLanding’s Leads dashboard reads from Postgres. |
| BotID | Helps protect the public quote form from automated submissions. |

The assessment shows one crew. Edge Config supports storefront routing for additional crews; see the [architecture walkthrough](docs/WALKTHROUGH.md).

See the [designer concierge](docs/CONCIERGE.md) and the [architecture walkthrough](docs/WALKTHROUGH.md).

## Run locally

Use Node.js 24 and pnpm.

```bash
git clone https://github.com/sergiogordon/crewlanding.git
cd crewlanding
pnpm install
cp .env.example .env.local
EVE_DISABLED=1 AI_FORCE_FALLBACK=1 pnpm dev
```

Open [the local landscaping demo](http://localhost:3000/s/brazos-valley). The default local database is embedded PGlite. The command above uses labeled template fallbacks so you can explore without Gateway credentials. See [`.env.example`](.env.example) for live integrations. Run `pnpm typecheck`, `pnpm test`, and `node --test tests/*.test.mjs` for local checks. The linked demo snapshot is the commit recorded by Vercel for the public demo and deck.

## Demo boundaries

- The hosted workflow, pricing engine, and image generation are real. The demo business, contact records, and prices are examples. The public demo does not send customer email.
- Renderings are concepts, not construction plans. The crew confirms scope and final pricing on site.
- The pilot targets a first estimate in under five minutes and a human callback in under one hour after the estimate. These are targets, not measured results or guarantees. Holding high-value estimates for owner approval is a proposed rollout control, not a live demo feature.
- Bundled sample-house image: [“1950s Ranch-style House California” by Mcheath](https://commons.wikimedia.org/wiki/File:1950s_Ranch-style_House_California.jpg), public domain.
