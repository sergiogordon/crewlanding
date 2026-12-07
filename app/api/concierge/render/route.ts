import { NextResponse } from "next/server";
import { checkBotId } from "botid/server";
import { z } from "zod";
import { one } from "@/lib/db";
import { parseDesign } from "@/lib/concierge/design";
import { loadMediaBytes } from "@/lib/estimate/media";
import { renderDesignOnPhoto } from "@/lib/estimate/design-render";
import { readRenderTicket, signRenderTicket } from "@/lib/concierge/render-ticket";
import { treatmentFor } from "@/lib/trades";

// Worst case: 15 s to load the photo, 15 s for the yard check, two image attempts of 50 s each
// (130 s), plus storing the result. The page waits a little longer than this (yard-render.tsx).
export const maxDuration = 150;

const MAX_BODY_BYTES = 4096;
const Body = z.object({
  tenantId: z.string().min(3).max(40).regex(/^[A-Za-z0-9_-]+$/),
  photoId: z.string().regex(/^m_[a-z0-9]+$/).max(60),
  sourceTicket: z.string().max(1200).optional(),
  design: z.record(z.string().max(20), z.unknown()).refine((o) => Object.keys(o).length <= 12),
});

/**
 * "Draw my design on my photo" from the designer concierge. The visitor's own uploaded photo
 * (or the example yard, which is uploaded the same way) is edited with the exact design. The same
 * function runs when the quote is submitted, so the estimate shows this very picture.
 * Layers: BotID, body cap, schema, photo must belong to this business, per-hour cap on fresh
 * drawings, daily AI allowance. Always answers 200 with a status so the page can show its own state.
 */
export async function POST(req: Request) {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return NextResponse.json({ error: "That request is too large." }, { status: 413 });
  const verdict = await checkBotId();
  if (verdict.isBot) return NextResponse.json({ error: "We couldn't accept this request." }, { status: 403 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Please check the request." }, { status: 400 });
  const { tenantId, photoId } = parsed.data;

  const tenant = await one<{ id: string; org_id: string; trade: string; business_name: string }>(
    "select t.id, t.org_id, t.trade, t.business_name from tenants t where t.id = $1 and exists (select 1 from site_versions v where v.tenant_id = t.id and v.status = 'published')",
    [tenantId],
  );
  if (!tenant || treatmentFor(tenant) !== "landscaping") return NextResponse.json({ error: "This business isn't accepting requests yet." }, { status: 404 });
  const design = parseDesign(parsed.data.design);
  if (!design) return NextResponse.json({ error: "Please check the design." }, { status: 400 });
  const row = await one<{ id: string }>("select id from media where id = $1 and tenant_id = $2 and kind = 'photo'", [photoId, tenant.id]);
  if (!row) return NextResponse.json({ error: "We couldn't find that photo. Upload it again." }, { status: 404 });
  const scope = { tenantId: tenant.id, photoId };
  const ticket = parsed.data.sourceTicket ? await readRenderTicket(parsed.data.sourceTicket, scope) : null;
  if (parsed.data.sourceTicket && !ticket) return NextResponse.json({ status: "unavailable", reason: "This concept session expired. Start a fresh concept from your original photo." });
  const sourceRow = ticket && await one<{ id: string }>(
    "select id from media where id = $1 and tenant_id = $2 and quote_id is null and kind = 'render'", [ticket.mediaId, tenant.id],
  );
  const [photo, sourceImage] = await Promise.all([
    loadMediaBytes(photoId).catch(() => null),
    sourceRow ? loadMediaBytes(sourceRow.id).catch(() => null) : null,
  ]);
  if (ticket && !sourceImage) return NextResponse.json({ status: "unavailable", reason: "We couldn't load the previous concept. Your saved versions are unchanged." });
  if (!photo) return NextResponse.json({ status: "unavailable", reason: "We couldn't read that photo." });

  const r = await renderDesignOnPhoto({ photo, design, tenantId: tenant.id, orgId: tenant.org_id, capFresh: true, ...(ticket && sourceImage ? { source: { id: ticket.mediaId, image: sourceImage, design: ticket.design } } : {}) }).catch(() => null);
  if (!r || r.status === "unavailable") return NextResponse.json({ status: "unavailable", reason: r?.reason ?? "The rendering isn't available right now.", ...(r?.status === "unavailable" && r.code ? { code: r.code } : {}) });
  const renderTicket = await signRenderTicket({ ...scope, mediaId: r.mediaId, design }).catch(() => null);
  if (!renderTicket) return NextResponse.json({ status: "unavailable", reason: "Couldn't save this concept session." });
  return NextResponse.json({ status: "ready", url: r.url, renderTicket, cached: r.cached }, { headers: { "Cache-Control": "private, no-store" } });
}
