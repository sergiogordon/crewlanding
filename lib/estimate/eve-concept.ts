import { createHash } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { one, query } from "@/lib/db";
import { parseDesign } from "@/lib/concierge/design";
import { eveDesignKey } from "@/lib/concierge/eve-design-key";
import { EVE_POPUP_TENANTS } from "@/lib/concierge/token";
import { authSecret } from "@/lib/secrets";
import { editConceptImage } from "./concept-render";

const ISSUER = "crewlanding-eve-concept";
const AUDIENCE = "eve-image-editor";
const signingKey = (secret: string) => new TextEncoder().encode(secret);

/** fromMediaId and instructions are set on revisions, so a submitted quote can keep the edit history. */
type ConceptSource = { tenant: string; visitor: string; photoId: string; mediaId: string; designKey?: string; fromMediaId?: string; instructions?: string };
export type EveConcept = { url: string; beforeUrl: string; editToken?: string };

/** A cached rendering can be shared by quotes, so authorize editing through the browser's source photo. */
export function signEveConcept(source: ConceptSource, secret = authSecret()) {
  return new SignJWT(source)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setExpirationTime("24h")
    .sign(signingKey(secret));
}

export async function verifyEveConcept(token: string, visitor: string, secret?: string): Promise<ConceptSource | null> {
  try {
    const { payload } = await jwtVerify(token, signingKey(secret ?? authSecret()), { algorithms: ["HS256"], issuer: ISSUER, audience: AUDIENCE });
    const { tenant, photoId, mediaId } = payload;
    if (payload.visitor !== visitor || typeof tenant !== "string" || !EVE_POPUP_TENANTS.includes(tenant)) return null;
    if (typeof photoId !== "string" || typeof mediaId !== "string") return null;
    const { designKey, fromMediaId, instructions } = payload;
    return {
      tenant, visitor, photoId, mediaId,
      ...(typeof designKey === "string" && /^[a-f0-9]{64}$/.test(designKey) ? { designKey } : {}),
      ...(typeof fromMediaId === "string" ? { fromMediaId } : {}),
      ...(typeof instructions === "string" ? { instructions } : {}),
    };
  } catch {
    return null;
  }
}

type EditResult = { concept: EveConcept } | { error: string; status: number };
const pending = new Map<string, Promise<EditResult>>();

export async function reviseEveConcept(source: ConceptSource, instructions: string): Promise<EditResult> {
  const version = createHash("sha256")
    .update(JSON.stringify([source.tenant, source.visitor, source.photoId, source.designKey, source.mediaId, instructions]))
    .digest("hex").slice(0, 40);
  const versionId = `eve_${version}`;
  const running = pending.get(versionId);
  if (running) return running;
  const edit = renderRevision(source, versionId, instructions).finally(() => pending.delete(versionId));
  pending.set(versionId, edit);
  return edit;
}

async function renderRevision(source: ConceptSource, versionId: string, instructions: string): Promise<EditResult> {
  const image = await one<{ org_id: string; before_url: string }>(
    `select t.org_id, p.url as before_url from media r
       join tenants t on t.id = r.tenant_id
       join media p on p.tenant_id = t.id and p.id = $3
      where r.id = $1 and r.tenant_id = $2 and r.kind = 'render' and r.quote_id is null and r.url is not null
        and p.kind = 'photo' and p.quote_id is null and p.eve_visitor = $4 and p.url is not null`,
    [source.mediaId, source.tenant, source.photoId, source.visitor],
  );
  if (!image) return { error: "This concept is no longer available. Ask Eve to draw it again.", status: 404 };

  const mediaId = `concept_${versionId}`;
  const lookup = () => one<{ url: string }>(
    "select url from media where id = $1 and tenant_id = $2 and kind = 'render' and quote_id is null and url is not null",
    [mediaId, source.tenant],
  );
  let result = await lookup();
  if (!result) {
    const edit = await editConceptImage({ tenant_id: source.tenant, org_id: image.org_id }, versionId, source.mediaId, instructions);
    if ("reason" in edit) return { error: edit.reason, status: 503 };
    result = await lookup();
  }
  if (!result) return { error: "The revised image could not be loaded. Try again.", status: 503 };
  return { concept: { url: result.url, beforeUrl: image.before_url, editToken: await signEveConcept({ tenant: source.tenant, visitor: source.visitor, photoId: source.photoId, mediaId, designKey: source.designKey, fromMediaId: source.mediaId, instructions }) } };
}

const EDIT_LIMIT = 8;

/**
 * Copy the homeowner's in-chat image edits onto the estimate Eve just sent, as saved concept edits,
 * so the estimate page shows them. Each edit token is checked against this browser, and the quote
 * must hold a copy of the very photo the concept was drawn on (lib/quote-submit.ts names those
 * copies m_<md5(quote:photo)>). The signed design must also match the stored quote design.
 */
export async function attachEveConcepts(estimateToken: string, editTokens: readonly string[], visitor: string): Promise<{ attached: number; saved: number } | null> {
  const quote = await one<{ id: string; tenant_id: string; concierge_design: unknown }>(
    "select id, tenant_id, concierge_design from quote_requests where token = $1",
    [estimateToken],
  );
  if (!quote) return null;
  const design = parseDesign(quote.concierge_design);
  if (!design) return { attached: 0, saved: 0 };
  const designKey = eveDesignKey(design);
  const sources = (await Promise.all(editTokens.map((token) => verifyEveConcept(token, visitor))))
    .filter((source): source is ConceptSource & { fromMediaId: string } => Boolean(source?.fromMediaId) && source?.tenant === quote.tenant_id && source.designKey === designKey);
  let attached = 0;
  let saved = 0;
  for (const source of sources) {
    const id = `edit_eve_${createHash("sha256").update(`${quote.id}:${source.mediaId}`).digest("hex").slice(0, 24)}`;
    const rows = await query<{ id: string }>(
      `insert into quote_concept_edits (id, quote_id, source_key, source_media_id, edit_key, instructions, status, output_media_id)
       select $1, $2,
         coalesce((select x.id from quote_concept_edits x where x.quote_id = $2 and x.output_media_id = $5 and x.status = 'ready' limit 1), 'eve:m_' || md5($2 || ':' || $8::text)),
         (select m.id from media m where m.id = $5 and m.tenant_id = $3 and m.kind = 'render'),
         $6, $7, 'ready', $4
       where exists (select 1 from media c join media p on p.id = $8 and p.tenant_id = c.tenant_id and p.kind = 'photo'
           where c.id = 'm_' || md5($2 || ':' || $8::text) and c.quote_id = $2 and c.kind = 'photo' and p.eve_visitor = $10)
         and exists (select 1 from media r where r.id = $4 and r.tenant_id = $3 and r.kind = 'render' and r.quote_id is null and r.url is not null)
         and (select count(*) from quote_concept_edits where quote_id = $2) < $9
       on conflict do nothing returning id`,
      [id, quote.id, quote.tenant_id, source.mediaId, source.fromMediaId, `eve:${source.mediaId}`,
        source.instructions?.trim() || "Edited in chat with Eve", source.photoId, EDIT_LIMIT, visitor],
    );
    attached += rows.length;
    // A lost response or duplicate submission may leave the edit already saved.
    if (rows.length || await one(
      `select e.id from quote_concept_edits e
        where e.id = $1 and e.quote_id = $2 and e.status = 'ready'
          and exists (select 1 from media c join media p on p.id = $3 and p.tenant_id = c.tenant_id and p.kind = 'photo'
            where c.id = 'm_' || md5($2 || ':' || $3::text) and c.quote_id = $2 and c.kind = 'photo' and p.eve_visitor = $4)`,
      [id, quote.id, source.photoId, visitor],
    )) saved++;
  }
  return { attached, saved };
}
