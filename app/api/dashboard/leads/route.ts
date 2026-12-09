import { NextResponse } from "next/server";
import { getSession, tenantForSession } from "@/lib/auth";
import { leadFeed } from "@/lib/lead-feed";

/** Polled by the live Leads view. The tenant must belong to the signed-in org. */
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in." }, { status: 401 });
  const id = new URL(req.url).searchParams.get("tenant") ?? "";
  const t = await tenantForSession(id, session);
  if (!t) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Slide 3 · Step 5: Load the lead feed for the authorized crew.
  return NextResponse.json(await leadFeed(t, session), { headers: { "cache-control": "no-store" } });
}
