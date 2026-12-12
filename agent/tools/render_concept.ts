// WALKTHROUGH: Eve's "show me" action. Draws the session's current design onto the homeowner's own
// uploaded photo. The agent runs as its own service, so it asks the app (POST /api/eve/actions),
// which uses the same renderDesignOnPhoto() as the quote workflow: the estimate page later shows
// this very picture (same cache key), with the studio's per-hour and daily AI caps.
import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { describeDesign } from "../../lib/concierge/design";
import { PHOTO_ID, callApp, popupActionClaims, popupDesign, popupTenant } from "../lib/popup";

type Rendered = { ok: true; status: "ready"; url: string; beforeUrl: string; model: string; editToken?: string; designKey: string } | { ok: true; status: "unavailable"; reason: string; beforeUrl?: string } | { ok: false; error: string };

export default defineDynamic((ctx) => popupTenant(ctx.session.auth.current) ? defineTool({
  description: "Draw the current design onto one of the homeowner's uploaded yard photos. Use a photoId from the page context. Takes up to two minutes.",
  label: { start: () => "Eve is bringing your dream yard to life" },
  inputSchema: z.object({ photoId: z.string().regex(PHOTO_ID).max(60) }),
  async execute({ photoId }, toolCtx) {
    const claims = popupActionClaims(toolCtx.session.auth.current, toolCtx.session.id);
    const design = popupDesign.get();
    const r = await callApp<Rendered>("render", { photoId, design }, claims, toolCtx.abortSignal);
    const base = { photoId, design: describeDesign(design) };
    if (!r.ok) return { ...base, status: "unavailable" as const, reason: r.error };
    if (r.status === "ready") return { ...base, status: "ready" as const, url: r.url, beforeUrl: r.beforeUrl, model: r.model, editToken: r.editToken, designKey: r.designKey };
    return { ...base, status: "unavailable" as const, reason: r.reason, beforeUrl: r.beforeUrl };
  },
  toModelOutput: (o) => ({
    type: "text",
    value: o.status === "ready"
      ? `The concept for "${o.design}" is drawn and shown to the homeowner next to their photo. It is illustrative.`
      : `The drawing could not be made: ${o.reason}`,
  }),
}) : null);
