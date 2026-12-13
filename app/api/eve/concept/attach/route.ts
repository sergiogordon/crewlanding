import { NextResponse, type NextRequest } from "next/server";
import { checkBotId } from "botid/server";
import { z } from "zod";
import { readBoundedJson } from "@/lib/bounded-json";
import { EVE_VISITOR_COOKIE, eveVisitorId } from "@/lib/concierge/popup-visitor";
import { attachEveConcepts } from "@/lib/rendering/eve-concept";
import { REVISION_TOKEN } from "@/lib/rendering/revisions";

// After Eve sends a quote, the popup posts the image edits made in chat so the estimate page shows them.
const maxBytes = 73_728;
const Body = z.object({
  estimateToken: z.string().regex(REVISION_TOKEN),
  editTokens: z.array(z.string().min(1).max(8192)).min(1).max(8),
});
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "cache-control": "private, no-store" } });

export async function POST(req: NextRequest) {
  const visitor = eveVisitorId(req.cookies.get(EVE_VISITOR_COOKIE)?.value);
  if (!visitor) return json({ error: "Open Eve again to save these images." }, 403);
  const input = await readBoundedJson(req, maxBytes);
  if (input.status === "too_large") return json({ error: "That request is too large." }, 413);
  const body = Body.safeParse(input.status === "ok" ? input.value : null);
  if (!body.success) return json({ error: "Nothing to save." }, 400);
  if ((await checkBotId()).isBot) return json({ error: "We couldn't verify your browser. Reload and try again." }, 403);
  const result = await attachEveConcepts(body.data.estimateToken, body.data.editTokens, visitor);
  return result ? json(result) : json({ error: "That estimate wasn't found." }, 404);
}
