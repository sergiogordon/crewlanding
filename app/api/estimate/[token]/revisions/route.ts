import { NextResponse } from "next/server";
import { readBoundedJson } from "@/lib/bounded-json";
import { checkBotId } from "botid/server";
import { z } from "zod";
import { MAX_CONCEPT_EDIT_LENGTH } from "@/lib/rendering/concepts";
import { conceptSource, conceptVersions, finishConceptEdit, reserveConceptEdit } from "@/lib/rendering/concept-store";
import { editConceptImage } from "@/lib/rendering/concept-render";
import { IMAGE_MODEL_IDS } from "@/lib/rendering/image-models";
import { revisionQuote } from "@/lib/rendering/revisions";
export const maxDuration = 150;
const MAX_BODY_BYTES = 4096;

const Body = z.strictObject({
  sourceId: z.string().min(3).max(80).regex(/^[a-z0-9_]+$/),
  instructions: z.string().trim().min(5).max(MAX_CONCEPT_EDIT_LENGTH),
  imageModel: z.enum(IMAGE_MODEL_IDS).optional(),
});
type Context = { params: Promise<{ token: string }> };
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "cache-control": "private, no-store" } });
const notFound = () => json({ error: "Estimate revisions are not available." }, 404);

export async function GET(_: Request, ctx: Context) {
  const quote = await revisionQuote((await ctx.params).token);
  return quote ? json({ versions: await conceptVersions(quote) }) : notFound();
}

export async function POST(req: Request, ctx: Context) {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return json({ error: "That request is too large." }, 413);
  const quote = await revisionQuote((await ctx.params).token);
  if (!quote) return notFound();
  if ((await checkBotId()).isBot) return json({ error: "We couldn't verify your browser. Reload and try again." }, 403);
  const read = await readBoundedJson(req, MAX_BODY_BYTES);
  if (read.status === "too_large") return json({ error: "That request is too large." }, 413);
  const parsed = Body.safeParse(read.status === "ok" ? read.value : null);
  if (!parsed.success) return json({ error: "Choose a rendering and describe the change in a few words." }, 400);
  const { sourceId, instructions, imageModel } = parsed.data;
  const source = await conceptSource(quote, sourceId);
  if (!source) return json({ error: "That rendering isn't available for this estimate." }, 404);
  const reserved = await reserveConceptEdit(quote, sourceId, source.id, instructions, imageModel);
  if (!reserved.version) return json({ error: "An edit is already rendering, or this estimate has reached its eight-edit limit." }, 409);
  if (!reserved.created) return json({ version: reserved.version });
  const output = await editConceptImage(quote, reserved.version.id, source.id, instructions, imageModel).catch(() => ({
    reason: "The revised rendering could not be saved. Earlier concepts are not affected.",
  }));
  const version = await finishConceptEdit(quote, reserved.version.id, output);
  return json({ version: version ?? reserved.version }, 201);
}
