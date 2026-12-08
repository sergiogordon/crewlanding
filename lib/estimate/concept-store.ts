import { createHash } from "node:crypto";
import { newId, one, query, transaction } from "@/lib/db";
import type { ImageModel } from "./image-models";
import type { ConceptVersion } from "./concepts";
import type { RevisionQuote } from "./revisions";

const LIMIT = 8;

type VersionRow = Omit<ConceptVersion, "createdAt" | "sourceId"> & { created_at: string | Date; source_id: string | null };
const asVersion = ({ created_at, source_id, ...rest }: VersionRow): ConceptVersion => ({
  ...rest, sourceId: source_id, createdAt: new Date(created_at).toISOString(),
});

const EDITS = `select x.id, 'edit' as kind, x.created_at, x.source_key as source_id, x.instructions,
  m.url, m.label as "imageModel", case when x.status = 'pending' and x.created_at <= now() - interval '3 minutes' then 'unavailable'
    when x.status = 'ready' and m.url is null then 'unavailable' else x.status end as status,
  case when x.status = 'pending' and x.created_at <= now() - interval '3 minutes'
    then 'The edit timed out. The source rendering is still saved.' else x.reason end as reason
  from quote_concept_edits x left join media m on m.id = x.output_media_id
    and m.kind = 'render' and m.tenant_id = $2`;

export async function conceptVersions(quote: RevisionQuote): Promise<ConceptVersion[]> {
  const params = [quote.id, quote.tenant_id];
  const [initial, earlier, edits] = await Promise.all([
    query<VersionRow>(
      `select id, 'initial' as kind, created_at, null as source_id, null as instructions, url,
         'ready' as status, null as reason from media where quote_id = $1 and tenant_id = $2
         and kind = 'render' and url is not null order by sort, created_at, id`, params),
    query<VersionRow>(
      `select r.id, 'earlier' as kind, r.created_at, null as source_id, null as instructions,
         m.url, 'ready' as status, null as reason from quote_estimate_revisions r join media m on m.id = r.render_media_id
         and m.tenant_id = $2 and m.kind = 'render' and m.url is not null
         where r.quote_id = $1 and r.render_status = 'ready' order by r.created_at, r.id`, params),
    query<VersionRow>(`${EDITS} where x.quote_id = $1 order by x.created_at, x.id`, params),
  ]);
  return [...initial, ...earlier, ...edits].map(asVersion);
}

/** Resolve a prior rendering by ID within the authorized quote and tenant;
 * no uploaded photo, unrelated render or externally supplied URL can be used. */
export function conceptSource(quote: RevisionQuote, id: string) {
  return one<{ id: string }>(
    `select m.id from media m where m.tenant_id = $2 and m.kind = 'render' and m.url is not null
       and ((m.id = $3 and m.quote_id = $1)
       or exists (select 1 from quote_estimate_revisions r where r.quote_id = $1 and r.id = $3 and r.render_status = 'ready' and r.render_media_id = m.id)
       or exists (select 1 from quote_concept_edits x where x.quote_id = $1 and x.id = $3 and x.status = 'ready' and x.output_media_id = m.id))`,
    [quote.id, quote.tenant_id, id],
  );
}

async function editBy(quote: RevisionQuote, clause: "edit_key" | "id", value: string) {
  const row = await one<VersionRow>(`${EDITS} where x.quote_id = $1 and x.${clause} = $3`, [quote.id, quote.tenant_id, value]);
  return row ? asVersion(row) : null;
}

export async function reserveConceptEdit(quote: RevisionQuote, sourceKey: string, sourceMedia: string, instructions: string, imageModel?: ImageModel) {
  const key = createHash("sha256").update(JSON.stringify([sourceKey, instructions.trim(), ...(imageModel ? [imageModel] : [])])).digest("hex");
  const id = newId("edit");
  const [, reserved] = await transaction([
    { text: "select id from quote_requests where id = $1 for update", params: [quote.id] },
    {
      text: `insert into quote_concept_edits (id, quote_id, source_key, source_media_id, edit_key, instructions, status)
        select $1,$2,$3,$4,$5,$6,'pending'
        where (select count(*) from quote_concept_edits where quote_id = $2) < $7
        and not exists (select 1 from quote_concept_edits where quote_id = $2
          and status = 'pending' and created_at > now() - interval '3 minutes')
        on conflict (quote_id, edit_key) do nothing returning id`,
      params: [id, quote.id, sourceKey, sourceMedia, key, instructions.trim(), LIMIT],
    },
  ]);
  return { created: Boolean(reserved[0]), version: await editBy(quote, "edit_key", key) };
}

export async function finishConceptEdit(quote: RevisionQuote, id: string, output: { mediaId: string } | { reason: string }) {
  const mediaId = "mediaId" in output ? output.mediaId : null;
  const reason = "reason" in output ? output.reason : null;
  await query(
    `update quote_concept_edits set status = $3, output_media_id = $4, reason = $5
      where quote_id = $1 and id = $2 and status = 'pending'
        and ($4::text is null or exists (select 1 from media where id = $4 and tenant_id = $6 and kind = 'render' and quote_id is null))`,
    [quote.id, id, mediaId ? "ready" : "unavailable", mediaId, reason, quote.tenant_id],
  );
  return editBy(quote, "id", id);
}
