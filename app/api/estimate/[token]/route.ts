import { NextResponse } from "next/server";
import { estimateViewFor } from "@/lib/estimate/store";

/** Live status + content for the customer's estimate page. The token is the capability. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-z0-9]{20,40}$/.test(token)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const view = await estimateViewFor({ token });
  if (!view) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(view, { headers: { "cache-control": "no-store" } });
}
