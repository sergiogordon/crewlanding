import { NextResponse } from "next/server";
import { estimateViewFor } from "@/lib/estimate/store";
import { logEventOnce } from "@/lib/leads";

// WALKTHROUGH: the customer's estimate page polls this. It reads whatever the workflow has
// recorded so far (stage: received -> reading -> pricing -> drawing -> sent) and holds no state itself.
/** Live status + content for the customer's estimate page. The token is the capability. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-z0-9]{20,40}$/.test(token)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Slide 3 · Step 4: Read the current estimate view for the browser poll.
  const view = await estimateViewFor({ token });
  if (!view) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // The page polls this until the estimate is sent, then shows it without a
  // reload, so the first "sent" answer is when the customer sees it. Record
  // the view here too (once), not only on a fresh page load.
  if (view.stage === "sent") await logEventOnce(view.quoteId, "estimate_viewed");
  return NextResponse.json(view, { headers: { "cache-control": "no-store" } });
}
