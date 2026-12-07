import { NextResponse } from "next/server";
import { checkBotId } from "botid/server";
import { z } from "zod";
import { AREA_RANGE, EDGE_RANGE, MULCHES, PLANTINGS, STYLES } from "@/lib/concierge/design";
import { renderDesignOnPhoto } from "@/lib/estimate/design-render";
import { loadMediaBytes } from "@/lib/estimate/media";
import { finishRevision, listEstimateRevisions, MAX_REVISIONS, reserveRevision, revisionBase, revisionDesignKey, revisionPhoto, revisionQuote } from "@/lib/estimate/revisions";

export const maxDuration = 150;

const Body = z.strictObject({
  design: z.strictObject({
    mulch: z.enum(MULCHES),
    planting: z.enum(PLANTINGS),
    style: z.enum(STYLES),
    color: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
    stones: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    area: z.number().int().min(AREA_RANGE.min).max(AREA_RANGE.max).optional(),
    edge: z.number().int().min(EDGE_RANGE.min).max(EDGE_RANGE.max).optional(),
  }),
});
const MAX_BODY_BYTES = 2048;

async function readDesignBody(req: Request): Promise<{ payload: unknown; tooLarge: boolean }> {
  const reader = req.body?.getReader();
  if (!reader) return { payload: null, tooLarge: false };
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => undefined);
        return { payload: null, tooLarge: true };
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    return { payload: JSON.parse(text + decoder.decode()), tooLarge: false };
  } catch {
    return { payload: null, tooLarge: false };
  } finally {
    reader.releaseLock();
  }
}
type Context = { params: Promise<{ token: string }> };
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "cache-control": "private, no-store" } });
const notFound = () => json({ error: "Estimate revisions are not available." }, 404);

export async function GET(_: Request, ctx: Context) {
  const quote = await revisionQuote((await ctx.params).token);
  if (!quote) return notFound();
  return json({ baseDesign: revisionBase(quote), revisions: await listEstimateRevisions(quote.id) });
}

export async function POST(req: Request, ctx: Context) {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return json({ error: "That request is too large." }, 413);
  const quote = await revisionQuote((await ctx.params).token);
  if (!quote) return notFound();
  if ((await checkBotId()).isBot) return json({ error: "We couldn't verify your browser. Reload and try again." }, 403);
  const { payload, tooLarge } = await readDesignBody(req);
  if (tooLarge) return json({ error: "That request is too large." }, 413);
  const parsed = Body.safeParse(payload);
  if (!parsed.success) return json({ error: "Please check the design." }, 400);
  const { design } = parsed.data;

  const base = revisionBase(quote);
  if (base && revisionDesignKey(base) === revisionDesignKey(design)) {
    return json({ error: "Change something in the design before saving a new version." }, 409);
  }
  const photo = await revisionPhoto(quote);
  const { created, revision } = await reserveRevision(quote, design, Boolean(photo));
  if (!revision) {
    const history = await listEstimateRevisions(quote.id);
    return json({ error: history.length >= MAX_REVISIONS ? "This estimate already has eight saved versions." : "A version is still drawing. Check back before saving another." }, 409);
  }
  if (!created || !photo) return json({ revision }, created ? 201 : 200);

  const bytes = await loadMediaBytes(photo.id).catch(() => null);
  const result = bytes
    ? await renderDesignOnPhoto({ photo: bytes, design, tenantId: quote.tenant_id, orgId: quote.org_id, capFresh: true }).catch(() => null)
    : null;
  const final = await finishRevision(quote, revision.id, result?.status === "ready"
    ? { mediaId: result.mediaId }
    : { reason: result?.reason ?? "The photo couldn't be rendered. Your design and price are saved." });
  return json({ revision: final ?? revision }, 201);
}
