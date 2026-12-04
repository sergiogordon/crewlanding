import { NextResponse } from "next/server";
import { devOnly, leads } from "../store";

/** Mirrors crm-mock/worker.js POST /leads: idempotent create, 503 on a simulated outage. */
export async function POST(req: Request) {
  if (!devOnly()) return NextResponse.json({ error: "not found" }, { status: 404 });
  const key = req.headers.get("idempotency-key") || "";
  if (!key) return NextResponse.json({ error: "Idempotency-Key header required" }, { status: 400 });
  if (req.headers.get("x-simulate-outage") === "1") {
    return NextResponse.json({ error: "CRM temporarily unavailable (drill)" }, { status: 503, headers: { "retry-after": "10" } });
  }
  const existing = leads.get(key);
  if (existing) return NextResponse.json({ id: existing.id, duplicate: true });
  const body = (await req.json().catch(() => ({}))) as { business?: string; name?: string };
  const lead = { id: `crm_${crypto.randomUUID().slice(0, 8)}`, idempotencyKey: key, business: String(body.business ?? ""), name: String(body.name ?? ""), receivedAt: new Date().toISOString() };
  leads.set(key, lead);
  return NextResponse.json({ id: lead.id, duplicate: false }, { status: 201 });
}

export async function GET() {
  if (!devOnly()) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ leads: [...leads.values()] });
}
