# CrewLanding

**From a yard photo to a first estimate.** CrewLanding gives landscaping crews a branded site where homeowners can describe a project, see a concept based on their photo, and get an itemized estimate. The model proposes the scope. Code applies the crew’s rates. The crew confirms the final price on site.

Built for the Vercel Solutions Architect take-home, inspired by a conversation with a landscaping owner in Godley, Texas who wanted to take on more jobs without spending more evenings writing estimates.

**[Try the live landscaping demo](https://brazos-valley.crewlanding.sergiogordon.us/#quote)** · **[View the presentation deck](https://crewlanding.sergiogordon.us/deck)** · **[Browse the code running in the demo](https://github.com/sergiogordon/crewlanding/tree/8f471cfb09b05294f52f4bd914b486a721fe62b9)**

## Try it in five minutes

1. Open the **Brazos Valley Landscaping** demo. Pick one or more services, pick a traditional or modern example yard, and answer the designer’s questions or type your own idea. No personal photo or contact details are needed.
2. Select **Generate my concept & estimate**. The estimate page shows progress, then an itemized range and a before/after comparison when the rendering is ready.
3. Select **Revise this design**. Try “Add a low, light-gray stone border around the flower bed.” The edit starts from the selected rendering, and earlier versions stay available to compare. Revising a concept does not change the price.
4. Select **Start new estimate** to try a different yard.

## How it works

| Layer | What it does |
| --- | --- |
| Next.js on Vercel | Serves the Brazos Valley storefront, quote form, and live estimate page where homeowners can compare and revise renderings. |
| Vercel Eve | Guides the homeowner through design choices and summarizes the conversation into an internal brief. It does not set prices or start the estimate. |
| Vercel Workflow | Runs the estimate in durable steps so a homeowner can follow progress without keeping the form open. |
| AI SDK and AI Gateway | Help scope work from photos and text and produce concept renderings. A deterministic pricing engine uses the crew’s cost sheet. |
| Vercel Blob and Neon Postgres | Store photos and renderings, and keep estimate records and revision history. |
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

Open [the local landscaping demo](http://localhost:3000/s/brazos-valley). The default local database is embedded PGlite. The command above uses labeled template fallbacks so you can explore without Gateway credentials. See [`.env.example`](.env.example) for live integrations. Run `pnpm typecheck`, `pnpm test`, and `node --test tests/*.test.mjs` for local checks. The linked demo snapshot above pins the exact source of the deployed presentation and revision flow.

## Demo boundaries

- The hosted workflow, pricing engine, and image generation are real. The demo business, contact records, and prices are examples. The public demo does not send customer email.
- Renderings are concepts, not construction plans. The crew confirms scope and final pricing on site.
- The public walkthrough is a pilot proposal, not measured business results. Start with one crew and one service, review estimates privately, then measure time to first estimate and human callback.
- Bundled sample-house image: [“1950s Ranch-style House California” by Mcheath](https://commons.wikimedia.org/wiki/File:1950s_Ranch-style_House_California.jpg), public domain.
