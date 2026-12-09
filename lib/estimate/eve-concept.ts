import { createHash } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { one } from "@/lib/db";
import { EVE_POPUP_TENANTS } from "@/lib/concierge/token";
import { authSecret } from "@/lib/secrets";
import { editConceptImage } from "./concept-render";

const ISSUER = "crewlanding-eve-concept";
const AUDIENCE = "eve-image-editor";
const signingKey = (secret: string) => new TextEncoder().encode(secret);

type ConceptSource = { tenant: string; visitor: string; photoId: string; mediaId: string };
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
    return { tenant, visitor, photoId, mediaId };
  } catch {
    return null;
  }
}

type EditResult = { concept: EveConcept } | { error: string; status: number };
const pending = new Map<string, Promise<EditResult>>();

export async function reviseEveConcept(source: ConceptSource, instructions: string): Promise<EditResult> {
  const version = createHash("sha256")
    .update(JSON.stringify([source.tenant, source.visitor, source.photoId, source.mediaId, instructions]))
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
  return { concept: { url: result.url, beforeUrl: image.before_url, editToken: await signEveConcept({ ...source, mediaId }) } };
}
