# Designer Concierge

`components/concierge/` adds a conversational designer to the Brazos Valley design studio. It is an [Eve](https://github.com/vercel/eve) agent (`agent/`) that turns plain-language requests ("black mulch", "roses instead of hedges", "more color", "scale up the stones", "make it modern") into a patch via the `update_design` tool.

- The live drawing and the sample estimate both come from `lib/concierge/design.ts`; the model never states a price.
- UI: shadcn components plus `@ui-sdk/react` (segmented control, scroll area).
- The browser gets a 15-minute token from `POST /api/concierge/token` (BotID-checked); the agent channel accepts only that, Vercel OIDC, or local dev.
- If the agent can't be reached, the same request goes through the built-in interpreter, so the demo never dead-ends.
- "Get this quote" hands a short brief and the full design object to the existing quote form. Submitting it is the only thing that creates a lead, and each quote id maps to one CRM receipt (the CRM dedupes on the `Idempotency-Key`).
- `EVE_DISABLED=1` runs the site without the agent. Eve needs AI Gateway reachable at startup; for `next start`, run `eve build` first.

All figures are fictional.
