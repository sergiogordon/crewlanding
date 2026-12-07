# Designer Concierge

The Brazos Valley Landscape Project Planner uses a single **Services → Photos → Design** flow. Visitors can upload a photo or pick a fictional example yard, then use the guided answers or chat in their own words.

- [Vercel Eve](https://github.com/vercel/eve) asks relevant follow-up questions and uses the typed `update_project_brief` tool to summarize design choices. The visitor’s own words remain part of the internal brief. Eve cannot price, render, or submit a quote.
- The browser gets a short-lived BotID-checked token. Eve sees the conversation, selected services and photo count, not the photo bytes or contact fields. The planner can still gather answers and ask bounded follow-ups if Eve is unavailable.
- On submit, Vercel Workflow hands the brief and photos to scoping, deterministic cost-sheet pricing, and image generation. Revisions edit the selected concept and keep earlier versions and the estimate price.
- `EVE_DISABLED=1 AI_FORCE_FALLBACK=1 pnpm dev` is the local no-credentials test path. Live generation requires AI Gateway access.

The demo never sends customer email or schedules an actual site visit.
