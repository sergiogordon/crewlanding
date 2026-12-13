import { conceptEditPrompt } from "./concepts";
import { FRESH_PREVIEW_CAP_PER_HOUR } from "./design-render";
import { loadMediaBytes, saveMedia } from "./media";
import { one } from "@/lib/db";
import { imageModelChain, type ImageModel } from "./image-models";
import type { RevisionQuote } from "./revisions";

export async function editConceptImage(scope: Pick<RevisionQuote, "tenant_id" | "org_id">, versionId: string, sourceMediaId: string, instructions: string, imageModel?: ImageModel): Promise<{ mediaId: string } | { reason: string }> {
  const ai = await import("../estimate/ai");
  if (!ai.gatewayAvailable()) return { reason: "Image editing is not available right now." };
  if ((await ai.estimateBudgetLeft(scope.org_id)) <= 0) return { reason: "Today's rendering allowance has been used." };
  const recent = await one<{ n: number }>(
    "select count(*)::int as n from media where tenant_id = $1 and kind = 'render' and quote_id is null and created_at > now() - interval '1 hour'",
    [scope.tenant_id],
  );
  if ((recent?.n ?? 0) >= FRESH_PREVIEW_CAP_PER_HOUR) return { reason: "The rendering queue is busy. Try again later." };
  const source = await loadMediaBytes(sourceMediaId).catch(() => null);
  if (!source) return { reason: "The source rendering could not be read. It has not been replaced." };
  const prompt = conceptEditPrompt(instructions);
  // Only the exact selected rendering is passed in. Same model chain as the
  // original estimate, one primary attempt and one fallback, no automatic retries.
  const ctx = { orgId: scope.org_id, tenantId: scope.tenant_id };
  for (const model of imageModelChain(imageModel, [ai.RENDER_MODEL(), ...ai.RENDER_FALLBACKS().slice(0, 1)])) {
    const image = await ai.editWithModel(model, source, prompt, ctx, { timeoutMs: 50_000, retries: 0 }).catch(() => null);
    if (!image) continue;
    const saved = await saveMedia({ id: `concept_${versionId}`, tenantId: scope.tenant_id, quoteId: null, kind: "render", bytes: image.bytes, contentType: image.contentType, label: model });
    return { mediaId: saved.id };
  }
  return { reason: imageModel ? "The selected image model couldn’t make that edit. Try another model. Your earlier versions are still saved." : "The rendering service couldn't make that edit. Your original and earlier versions are still saved." };
}
