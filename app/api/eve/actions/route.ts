import { NextResponse } from "next/server";
import { z } from "zod";
import { newId, one, query } from "@/lib/db";
import { authSecret } from "@/lib/secrets";
import { conciergeService, designBrief, parseDesign, renderSignature } from "@/lib/concierge/design";
import { EVE_POPUP_TENANTS } from "@/lib/concierge/token";
import { eveQuoteKey, eveSessionKeyPrefix, verifyEveActionToken } from "@/lib/eve-actions";
import { loadMediaBytes } from "@/lib/estimate/media";
import { renderDesignOnPhoto } from "@/lib/estimate/design-render";
import { submitQuote } from "@/lib/quote-submit";
import { treatmentFor } from "@/lib/trades";

// WALKTHROUGH: where the Eve popup's actions run. The agent is its own service, so its
// render_concept and submit_quote tools call this route with a short-lived token signed with
// AUTH_SECRET (lib/eve-actions.ts). The token names the business; everything else is checked here.
// Same render cap path as /api/concierge/render (capFresh), same quote path as /api/quote.

// Worst case for a render: load the photo, the yard check, two 50 s image attempts, storing it.
export const maxDuration = 160;
const MAX_BODY_BYTES = 4096;
const PHOTO = z.string().regex(/^m_[a-z0-9]+$/).max(60);
const DESIGN = z.record(z.string().max(20), z.unknown()).refine((o) => Object.keys(o).length <= 12);
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("render"), photoId: PHOTO, design: DESIGN }),
  z.object({
    action: z.literal("submit"), photoIds: z.array(PHOTO).max(4).default([]), note: z.string().trim().max(300).optional(),
    design: DESIGN,
  }),
]);
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "cache-control": "no-store" } });

export async function POST(req: Request) {
  const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  let secret: string;
  try { secret = authSecret(); } catch { return json({ error: "Eve's actions are offline." }, 503); }
  const claims = bearer ? await verifyEveActionToken(bearer, secret) : null;
  if (!claims || !EVE_POPUP_TENANTS.includes(claims.tenant)) return json({ error: "Not allowed." }, 401);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return json({ error: "That request is too large." }, 413);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Please check the request." }, 400);
  const body = parsed.data;

  const tenant = await one<{ id: string; org_id: string; trade: string }>(
    "select t.id, t.org_id, t.trade from tenants t where t.id = $1 and exists (select 1 from site_versions v where v.tenant_id = t.id and v.status = 'published')",
    [claims.tenant],
  );
  if (!tenant || treatmentFor(tenant) !== "landscaping") return json({ error: "This business isn't accepting requests yet." }, 404);
  const design = parseDesign(body.design);
  if (!design) return json({ error: "Please check the design." }, 400);

  if (body.action === "render") {
    const photo = await one<{ url: string }>("select url from media where id = $1 and tenant_id = $2 and kind = 'photo'", [body.photoId, tenant.id]);
    if (!photo) return json({ ok: true, status: "unavailable", reason: "I couldn't find that photo. Please upload it again." });
    const bytes = await loadMediaBytes(body.photoId).catch(() => null);
    if (!bytes) return json({ ok: true, status: "unavailable", reason: "I couldn't read that photo.", beforeUrl: photo.url });
    const r = await renderDesignOnPhoto({ photo: bytes, design, tenantId: tenant.id, orgId: tenant.org_id, capFresh: true }).catch(() => null);
    if (!r || r.status === "unavailable") return json({ ok: true, status: "unavailable", reason: r?.reason ?? "The drawing isn't available right now.", beforeUrl: photo.url });
    return json({ ok: true, status: "ready", url: r.url, beforeUrl: photo.url, model: r.model });
  }

  // Submit. Photos must be this business's own: either not yet in a quote, or in an earlier quote
  // from this same chat (a revised design). Those are copied, so each estimate keeps its own photos.
  const photoIds = [...new Set(body.photoIds)];
  const rows = photoIds.length
    ? await query<{ id: string; quote_id: string | null; same_chat: boolean }>(
      `select m.id, m.quote_id, coalesce(q.idempotency_key like $3, false) as same_chat
         from media m left join quote_requests q on q.id = m.quote_id
        where m.id = any($1::text[]) and m.tenant_id = $2 and m.kind = 'photo'`,
      [photoIds, tenant.id, `${eveSessionKeyPrefix(claims.session)}%`])
    : [];
  const mediaIds: string[] = [];
  const copies: string[] = [];
  for (const id of photoIds) {
    const row = rows.find((r) => r.id === id);
    if (!row) continue;
    if (!row.quote_id) { mediaIds.push(id); continue; }
    if (!row.same_chat) continue;
    const copy = newId("m");
    await query(
      `insert into media (id, tenant_id, quote_id, kind, url, content_type, data, label, bytes)
       select $1, tenant_id, null, kind, case when data is null then url else '/api/media/' || $1 end, content_type, data, label, bytes from media where id = $2`,
      [copy, id]);
    mediaIds.push(copy);
    copies.push(copy);
  }
  const live = await one<{ content_json: { services?: { name: string }[] } }>(
    "select content_json from site_versions where tenant_id = $1 and status = 'published' order by published_at desc limit 1", [tenant.id]);
  const service = conciergeService(live?.content_json?.services?.map((s) => s.name) ?? []);
  const message = [designBrief(design), body.note ? `Homeowner note: ${body.note}` : ""].filter(Boolean).join("\n\n").slice(0, 800);
  const result = await submitQuote({
    tenantId: tenant.id, services: service ? [service] : undefined, message, mediaIds, design,
    // The key is derived here from the signed chat id, so a chat can only ever repeat its own quotes.
    idempotencyKey: eveQuoteKey(claims.session, { design: renderSignature(design), photoIds, note: body.note }),
  });
  // A repeat returns the earlier quote without attaching anything; drop the copies it didn't use.
  if (copies.length && (!result.ok || result.duplicate)) {
    await query("delete from media where id = any($1::text[]) and quote_id is null", [copies]).catch(() => undefined);
  }
  if (!result.ok) return json({ ok: false, error: result.error }, result.status);
  return json({ ok: true, estimateUrl: `/e/${result.token}`, duplicate: Boolean(result.duplicate), photos: mediaIds.length });
}
