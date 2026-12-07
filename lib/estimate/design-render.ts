import { createHash } from "node:crypto";
import { one } from "@/lib/db";
import { buildRenderPrompt, changedFields, renderSignature, RENDER_PROMPT_VERSION, type Design } from "@/lib/concierge/design";
import { saveMedia } from "./media";

/**
 * The one place a concierge design becomes a picture of the visitor's own yard.
 *
 *   photo bytes + design -> cache key -> (hit) the stored rendering
 *                                     -> (miss) image-edit model, one fallback model, hard timeouts
 *                                              -> stored in Blob -> same URL for everyone who asks
 *
 * The concierge preview and the estimate page both call renderDesignOnPhoto with the same photo
 * and design, so they get the same key and therefore the very same stored image. A failure is
 * returned as `unavailable`; it is never replaced with a made-up picture and never blocks a quote.
 */
export type DesignRender =
  | { status: "ready"; mediaId: string; url: string; contentType: string; model: string; cached: boolean }
  | { status: "unavailable"; reason: string; /** "not_a_yard": the photo is not a yard, so nothing was drawn. */ code?: "not_a_yard" };

export const NOT_A_YARD_REASON = "This photo doesn't look like a yard. Try a photo of the area you want designed.";

export type RenderDeps = {
  /** True when an image model can be called at all (gateway configured). */
  available: () => boolean;
  /** Calls left in today's AI allowance for this workspace. */
  budgetLeft: (orgId: string) => Promise<number>;
  /** One image-edit call. Returns null when the model gave no image; throws on error or timeout. */
  edit: (model: string, photo: { bytes: Uint8Array; contentType: string }, prompt: string, ctx: { orgId: string; tenantId: string }, opts: { timeoutMs: number; retries: number }) => Promise<{ bytes: Uint8Array; contentType: string } | null>;
  /** Vision gate: is the photo a yard or house exterior? "unknown" (check failed) fails open. */
  checkYard: (photo: { bytes: Uint8Array; contentType: string }, ctx: { orgId: string; tenantId: string }) => Promise<"yard" | "not_yard" | "unknown">;
  /** The primary model, then at most one fallback. */
  models: () => string[];
  /** Largest side, in px, a photo is shrunk to before it is sent to a model (caps input cost). */
  maxInputPx: number;
  /** Per-attempt timeout. Two attempts at most, so the worst case is twice this. */
  timeoutMs: number;
};

export const ATTEMPT_TIMEOUT_MS = 50_000;
/** Fresh (uncached) renderings one business may make for previews per hour. Cache hits are free. */
export const FRESH_PREVIEW_CAP_PER_HOUR = 40;

async function defaultDeps(): Promise<RenderDeps> {
  const ai = await import("./ai");
  return {
    available: ai.gatewayAvailable,
    budgetLeft: ai.estimateBudgetLeft,
    edit: (model, photo, prompt, ctx, opts) => ai.editWithModel(model, photo, prompt, ctx, opts),
    checkYard: (photo, ctx) => ai.checkYardPhoto(photo, ctx),
    models: () => [ai.RENDER_MODEL(), ...ai.RENDER_FALLBACKS().slice(0, 1)],
    maxInputPx: 1280,
    timeoutMs: ATTEMPT_TIMEOUT_MS,
  };
}

const sha256 = (data: Uint8Array | string) => createHash("sha256").update(data).digest("hex");

/** Stable id for "this design drawn on this photo, for this business". */
export function renderCacheKey(input: { tenantId: string; photoBytes: Uint8Array; design: Design; sourceId?: string }) {
  const sig = JSON.stringify(renderSignature(input.design));
  return sha256(`v${RENDER_PROMPT_VERSION}|${input.tenantId}|${sha256(input.photoBytes)}|${sig}${input.sourceId ? `|revision:${input.sourceId}` : ""}`).slice(0, 40);
}
export const cacheMediaId = (key: string) => `rd_${key}`;

/** Final instruction: the design prompt plus the rules that apply to every edit. */
export const editInstruction = (design: Design) =>
  `${buildRenderPrompt(design)}\n\nDo not add people, text, logos or watermarks. Return only the edited photo, which must be recognizably the same photograph.`;

async function shrink(photo: { bytes: Uint8Array; contentType: string }, maxPx: number) {
  try {
    const sharp = (await import("sharp")).default;
    const out = await sharp(photo.bytes).rotate().resize({ width: maxPx, height: maxPx, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 86 }).toBuffer();
    return { bytes: new Uint8Array(out), contentType: "image/jpeg" };
  } catch {
    return photo;
  }
}

/** Verdicts of the yard check by photo hash, so retries and the estimate don't pay for it twice. */
const verdicts = new Map<string, "yard" | "not_yard">();
const inFlight = new Map<string, Promise<DesignRender>>();

type Photo = { bytes: Uint8Array; contentType: string };
type RenderInput = { photo: Photo; design: Design; tenantId: string; orgId: string; capFresh?: boolean;
  source?: { id: string; design: Design; image: Photo } };

export async function renderDesignOnPhoto(
  input: RenderInput,
  depsOverride?: Partial<RenderDeps>,
): Promise<DesignRender> {
  const key = renderCacheKey({ tenantId: input.tenantId, photoBytes: input.photo.bytes, design: input.design, sourceId: input.source?.id });
  const pending = inFlight.get(key);
  if (pending) return pending; // two callers asking for the same drawing share one model call
  const run = draw(key, input, depsOverride).finally(() => inFlight.delete(key));
  inFlight.set(key, run);
  return run;
}

async function draw(
  key: string,
  input: RenderInput,
  depsOverride?: Partial<RenderDeps>,
): Promise<DesignRender> {
  const mediaId = cacheMediaId(key);
  const find = () => one<{ id: string; url: string; content_type: string; model: string | null }>(
    "select id, url, content_type, label as model from media where id = $1 and tenant_id = $2 and quote_id is null and kind = 'render'", [mediaId, input.tenantId]);
  const hit = await find();
  if (hit?.url) return { status: "ready", mediaId: hit.id, url: hit.url, contentType: hit.content_type, model: hit.model ?? "cached", cached: true };

  const deps: RenderDeps = { ...(await defaultDeps()), ...depsOverride };
  if (!deps.available()) return { status: "unavailable", reason: "Image generation isn't configured." };
  if ((await deps.budgetLeft(input.orgId)) <= 0) return { status: "unavailable", reason: "Today's rendering allowance is used up." };
  if (input.capFresh) {
    const recent = await one<{ n: number }>(
      "select count(*)::int as n from media where tenant_id = $1 and kind = 'render' and quote_id is null and created_at > now() - interval '1 hour'", [input.tenantId]);
    if ((recent?.n ?? 0) >= FRESH_PREVIEW_CAP_PER_HOUR) return { status: "unavailable", reason: "Lots of people are drawing designs right now. Try again in a few minutes." };
  }

  const photo = await shrink(input.source?.image ?? input.photo, deps.maxInputPx);
  const ctx = { orgId: input.orgId, tenantId: input.tenantId };
  // Only a clear "this is not a yard" stops the drawing. If the check itself fails we draw anyway.
  const photoHash = sha256(input.photo.bytes);
  let verdict: "yard" | "not_yard" | "unknown" | undefined = input.source ? "yard" : verdicts.get(photoHash);
  if (!verdict) {
    verdict = await deps.checkYard(await shrink(input.photo, 768), ctx).catch(() => "unknown" as const);
    if (verdict !== "unknown") { verdicts.set(photoHash, verdict); if (verdicts.size > 200) verdicts.delete(verdicts.keys().next().value as string); }
  }
  if (verdict === "not_yard") return { status: "unavailable", reason: NOT_A_YARD_REASON, code: "not_a_yard" };
  const prompt = input.source
    ? `This is the homeowner's last approved-to-edit concept. Make a small revision to the existing image, not a fresh design. Change only these aspects of the planting bed: ${changedFields(input.source.design, input.design).join(", ")}. Preserve everything else, including framing and existing features. The complete design below describes the target; do not redraw aspects that did not change.\n\n${editInstruction(input.design)}`
    : editInstruction(input.design);
  let reason = "The model returned no image.";
  for (const model of deps.models().slice(0, 2)) {
    try {
      const out = await deps.edit(model, photo, prompt, ctx, { timeoutMs: deps.timeoutMs, retries: 0 });
      if (!out) { reason = "The model returned no image."; continue; }
      // Label carries the model name; the row is the cache entry (no quote), shared by preview and estimate.
      const saved = await saveMedia({ id: mediaId, tenantId: input.tenantId, quoteId: null, kind: "render", bytes: out.bytes, contentType: out.contentType, label: model });
      return { status: "ready", mediaId: saved.id, url: saved.url, contentType: out.contentType, model, cached: false };
    } catch (err) {
      const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
      reason = timedOut ? "The drawing took too long." : "The image model couldn't draw this one.";
    }
  }
  // Another request may have finished the same drawing while this one was failing.
  const late = await find();
  if (late?.url) return { status: "ready", mediaId: late.id, url: late.url, contentType: late.content_type, model: late.model ?? "cached", cached: true };
  return { status: "unavailable", reason };
}
