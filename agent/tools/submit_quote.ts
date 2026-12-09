// WALKTHROUGH: Eve's only action with consequences. Sends the session's design (and photos) to the
// business as a real quote request through the app (POST /api/eve/actions -> lib/quote-submit.ts):
// lead saved, durable workflow started, estimate link returned.
// It always waits for the homeowner to press Approve in the popup (human in the loop). The same
// design and photos give the same quote back (idempotency key); a changed design is a new estimate.
import { createHash } from "node:crypto";
import { defineDynamic, defineTool } from "eve/tools";
import { always } from "eve/tools/approval";
import { z } from "zod";
import { describeDesign, money, priceDesign, renderSignature } from "../../lib/concierge/design";
import { PHOTO_ID, callApp, popupDesign, popupTenant, requirePopupTenant } from "../lib/popup";

type Submitted = { ok: true; estimateUrl: string; duplicate: boolean; photos: number } | { ok: false; error: string };

const schema = z.object({
  photoIds: z.array(z.string().regex(PHOTO_ID).max(60)).max(4).optional().describe("The homeowner's uploaded photo ids from the page context, first one is redrawn"),
  note: z.string().trim().max(300).optional().describe("Anything the homeowner wants the crew to know, in their words"),
});

export default defineDynamic((ctx) => popupTenant(ctx.session.auth.current) ? defineTool({
  description: "Send the current design to the business as an official estimate request. The homeowner must approve. Returns a link to their estimate page.",
  label: { start: () => "Sending your estimate request" },
  inputSchema: schema,
  approval: {
    request: always(),
    prompt: () => {
      try {
        const p = priceDesign(popupDesign.get());
        return `Send this design to the crew for an official estimate (currently ${money(p.low)} to ${money(p.high)})?`;
      } catch {
        return "Send this design to the crew for an official estimate?";
      }
    },
  },
  async execute({ photoIds = [], note }, toolCtx) {
    const tenant = requirePopupTenant(toolCtx.session.auth.current);
    const design = popupDesign.get();
    const ids = [...new Set(photoIds)];
    // Same design + photos in the same chat = same quote back; a changed design is a new estimate.
    const idempotencyKey = createHash("sha256").update(JSON.stringify([toolCtx.session.id, renderSignature(design), ids])).digest("base64url").slice(0, 40);
    const r = await callApp<Submitted>("submit", { photoIds: ids, note, design, idempotencyKey }, { tenant, session: toolCtx.session.id }, toolCtx.abortSignal);
    if (!r.ok) return { ok: false as const, error: r.error };
    const p = priceDesign(design);
    return {
      ok: true as const, estimateUrl: r.estimateUrl, duplicate: r.duplicate,
      photos: r.photos, design: describeDesign(design), estimate: { low: p.low, high: p.high },
    };
  },
  toModelOutput: (o) => ({
    type: "text",
    value: o.ok
      ? `${o.duplicate ? "This exact design was already sent; same estimate link." : "Sent."} The popup shows the estimate link. Range ${money(o.estimate.low)} to ${money(o.estimate.high)}, with ${o.photos} photo(s). The crew confirms the final price on a site visit.`
      : `Not sent: ${o.error}`,
  }),
}) : null);
