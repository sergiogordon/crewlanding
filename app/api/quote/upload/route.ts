import { NextResponse } from "next/server";
import { checkBotId } from "botid/server";
import { one } from "@/lib/db";
import { saveMedia } from "@/lib/estimate/media";
import { isSampleKey } from "@/lib/estimate/samples";

// WALKTHROUGH: photos are uploaded one at a time *before* the quote is submitted; they sit unattached
// (quote_id null) until /api/quote claims them by id. Bytes are stored by saveMedia (lib/estimate/media.ts).
const TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 3 * 1024 * 1024;

/**
 * Photo intake for the public quote form. The browser has already resized each
 * photo (and pulled still frames out of videos), so uploads are small.
 * Same defenses as the quote endpoint: Firewall rate limit, BotID, type and size checks.
 */
export async function POST(req: Request) {
  const verdict = await checkBotId();
  if (verdict.isBot) return NextResponse.json({ error: "We couldn't accept this upload." }, { status: 403 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const tenantId = String(form?.get("tenantId") ?? "");
  const sample = String(form?.get("sample") ?? "");
  if (!(file instanceof File) || !tenantId || tenantId.length > 40) return NextResponse.json({ error: "Missing photo." }, { status: 400 });
  if (!TYPES.has(file.type)) return NextResponse.json({ error: "Photos must be JPEG, PNG or WebP." }, { status: 415 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "That photo is too large." }, { status: 413 });

  const tenant = await one<{ id: string }>(
    "select t.id from tenants t where t.id = $1 and exists (select 1 from site_versions v where v.tenant_id = t.id and v.status = 'published')",
    [tenantId],
  );
  if (!tenant) return NextResponse.json({ error: "This business isn't accepting requests yet." }, { status: 404 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const saved = await saveMedia({
    tenantId: tenant.id, kind: "photo", bytes, contentType: file.type,
    label: sample && isSampleKey(sample) ? `sample:${sample}` : (String(form?.get("label") ?? "").slice(0, 60) || null),
  });
  return NextResponse.json({ ok: true, id: saved.id, url: saved.url });
}
