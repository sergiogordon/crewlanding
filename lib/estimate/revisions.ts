import { createHash } from "node:crypto";
import { newId, one, query, transaction } from "@/lib/db";
import { parseDesign, priceDesign, renderSignature, type Design } from "@/lib/concierge/design";
import type { Pricing } from "@/lib/estimate/pricing";
import type { EstimateRevision, RevisionRenderStatus } from "./revision-types";

export const MAX_REVISIONS = 8;
export const REVISION_TOKEN = /^[a-z0-9]{20,40}$/;
const EXPIRED_RENDER = "The drawing timed out. Your price and design are saved.";

export type RevisionQuote = {
  id: string;
  tenant_id: string;
  org_id: string;
  concierge_design: unknown;
};

type RevisionRow = {
  id: string;
  created_at: string | Date;
  design: Design | string;
  pricing: Pricing | string;
  render_status: RevisionRenderStatus;
  render_reason: string | null;
  url: string | null;
  expired: boolean;
};

const decode = <T>(value: T | string): T => typeof value === "string" ? JSON.parse(value) as T : value;

export function revisionDesignKey(design: Design): string {
  return createHash("sha256").update(JSON.stringify(renderSignature(design))).digest("hex");
}

function view(row: RevisionRow): EstimateRevision {
  const status = row.expired || (row.render_status === "ready" && !row.url) ? "unavailable" : row.render_status;
  return {
    id: row.id,
    createdAt: new Date(row.created_at).toISOString(),
    design: decode(row.design),
    pricing: decode(row.pricing),
    render: {
      status,
      url: status === "ready" ? row.url : null,
      reason: row.expired ? EXPIRED_RENDER : status === "unavailable" ? row.render_reason || "This rendering is no longer available." : null,
    },
  };
}

export function revisionQuote(token: string) {
  if (!REVISION_TOKEN.test(token)) return Promise.resolve(null);
  // The existing estimate token is the access capability. A client-supplied
  // tenant, photo URL, media ID or quote ID is never used to select assets.
  return one<RevisionQuote>(
    `select q.id, q.tenant_id, t.org_id, q.concierge_design
       from quote_requests q join tenants t on t.id = q.tenant_id
      where q.token = $1 and q.estimate_status = 'sent' and t.id = 't_demo_brazos'`,
    [token],
  );
}

export function revisionBase(quote: RevisionQuote): Design | null {
  return parseDesign(decode(quote.concierge_design));
}

export function revisionPhoto(quote: RevisionQuote) {
  return one<{ id: string }>(
    "select id from media where quote_id = $1 and tenant_id = $2 and kind = 'photo' order by sort, created_at, id limit 1",
    [quote.id, quote.tenant_id],
  );
}

const SELECT = `select r.id, r.created_at, r.design, r.pricing, r.render_status, r.render_reason,
  m.url, r.render_status = 'pending' and r.created_at <= now() - interval '3 minutes' as expired
  from quote_estimate_revisions r
  join quote_requests q on q.id = r.quote_id
  left join media m on m.id = r.render_media_id and m.tenant_id = q.tenant_id
    and m.kind = 'render' and m.quote_id is null`;

export async function listEstimateRevisions(quoteId: string) {
  return (await query<RevisionRow>(`${SELECT} where r.quote_id = $1 order by r.created_at asc, r.id asc`, [quoteId])).map(view);
}

async function byDesign(quoteId: string, key: string) {
  const row = await one<RevisionRow>(`${SELECT} where r.quote_id = $1 and r.design_key = $2`, [quoteId, key]);
  return row ? view(row) : null;
}

export async function reserveRevision(quote: RevisionQuote, design: Design, hasPhoto: boolean) {
  const key = revisionDesignKey(design);
  const id = newId("rev");
  // Serialize saves for one quote. The separate SQL statements inside a
  // transaction see the previous holder's committed latest rows.
  const [, inserted] = await transaction([
    { text: "select id from quote_requests where id = $1 for update", params: [quote.id] },
    {
      text: `insert into quote_estimate_revisions (id, quote_id, design_key, design, pricing, render_status)
             select $1, $2, $3, $4, $5, $6
             where (select count(*) from quote_estimate_revisions where quote_id = $2) < $7
               and not exists (select 1 from quote_estimate_revisions where quote_id = $2
                 and render_status = 'pending' and created_at > now() - interval '3 minutes')
             on conflict (quote_id, design_key) do nothing returning id`,
      params: [id, quote.id, key, JSON.stringify(design), JSON.stringify(priceDesign(design)), hasPhoto ? "pending" : "no_photo", MAX_REVISIONS],
    },
  ]);
  return { created: Boolean(inserted[0]), revision: await byDesign(quote.id, key) };
}

export async function finishRevision(quote: RevisionQuote, id: string, render: { mediaId: string } | { reason: string }) {
  const media = "mediaId" in render ? render.mediaId : null;
  const reason = "reason" in render ? render.reason : null;
  await query(
    `update quote_estimate_revisions set render_status = $3, render_media_id = $4, render_reason = $5
      where id = $1 and quote_id = $2 and render_status = 'pending'
        and ($4::text is null or exists (
          select 1 from media where id = $4 and tenant_id = $6 and quote_id is null and kind = 'render'
        ))`,
    [id, quote.id, media ? "ready" : "unavailable", media, reason, quote.tenant_id],
  );
  const row = await one<RevisionRow>(`${SELECT} where r.quote_id = $1 and r.id = $2`, [quote.id, id]);
  return row ? view(row) : null;
}
