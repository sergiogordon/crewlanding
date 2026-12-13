import { NextResponse, type NextRequest } from "next/server";
import { checkBotId } from "botid/server";
import { z } from "zod";
import { readBoundedJson } from "@/lib/bounded-json";
import { EVE_VISITOR_COOKIE, eveVisitorId } from "@/lib/concierge/popup-visitor";
import { MAX_CONCEPT_EDIT_LENGTH } from "@/lib/rendering/concepts";
import { reviseEveConcept, verifyEveConcept } from "@/lib/rendering/eve-concept";

export const maxDuration = 150;
// Revision tokens carry the edit instructions, so allow for long multi-byte text.
const maxBytes = 12_288;
const Body = z.object({ editToken: z.string().min(1).max(8192), instructions: z.string().trim().min(5).max(MAX_CONCEPT_EDIT_LENGTH) });
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "cache-control": "private, no-store" } });

export async function POST(req: NextRequest) {
  const visitor = eveVisitorId(req.cookies.get(EVE_VISITOR_COOKIE)?.value);
  if (!visitor) return json({ error: "Ask Eve to draw a concept before editing it." }, 403);
  const input = await readBoundedJson(req, maxBytes);
  if (input.status === "too_large") return json({ error: "That request is too large." }, 413);
  const body = Body.safeParse(input.status === "ok" ? input.value : null);
  if (!body.success) return json({ error: "Describe the image change in a few words." }, 400);
  const source = await verifyEveConcept(body.data.editToken, visitor);
  if (!source) return json({ error: "This concept can no longer be edited. Ask Eve to draw it again." }, 403);
  if ((await checkBotId()).isBot) return json({ error: "We couldn't verify your browser. Reload and try again." }, 403);
  const result = await reviseEveConcept(source, body.data.instructions).catch(() => ({ error: "The revised image couldn't be saved. Try again.", status: 503 }));
  return "error" in result ? json({ error: result.error }, result.status) : json(result);
}
