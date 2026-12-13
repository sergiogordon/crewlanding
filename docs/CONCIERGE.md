# Designing with Eve

**Design with Eve** opens the [workspace](../components/eve/eve-popup.tsx) at `#eve`. The [session hook](../components/eve/use-yard-session.ts) connects the visitor’s uploaded or sample photo to the conversation. [Conversation cards](../components/eve/eve-messages.tsx) show the live range, concept and approval request.

- [Update design](../agent/tools/update_design.ts) changes scope. Pricing comes from code.
- [Render concept](../agent/tools/render_concept.ts) draws the selected design. The homeowner can retry an unavailable drawing or continue with the price alone.
- [Submit quote](../agent/tools/submit_quote.ts) requires approval. The [submission service](../lib/quotes/submit.ts) saves the lead before starting durable work.

The [designer instructions](../agent/instructions/designer.ts) govern the customer conversation. [Design state](../lib/design/design.ts), [pricing](../lib/pricing/pricing.ts), and [rendering](../lib/rendering/design-render.ts) are separate from the agent tools. Selecting an example yard or uploading photos sends them to Eve with the current ideas and note.

The [token route](../app/api/concierge/token/route.ts) issues a short-lived token for the browser. The [Eve actions route](../app/api/eve/actions/route.ts) handles rendering and approved quote submission. The [estimate page](../components/estimate/estimate-live.tsx) can show a price while the concept is still rendering. [Image revisions](../lib/rendering/revisions.ts) keep previous versions and the original price.

The public demo never sends customer email or schedules an actual site visit.
