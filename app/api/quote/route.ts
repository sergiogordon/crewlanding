import { NextResponse } from "next/server";
import { checkBotId } from "botid/server";
import { z } from "zod";
import { start } from "workflow/api";
import { query, one } from "@/lib/db";
import { logEvent } from "@/lib/leads";
import { ContactSchema } from "@/lib/contact";
import { newEstimateToken } from "@/lib/tokens";
import { treatmentFor } from "@/lib/trades";
import { parseDesign } from "@/lib/concierge/design";
import { createQuoteOnce, parseIdempotencyKey } from "@/lib/quote-idempotency";
import { quoteFollowUp } from "@/workflows/quote-follow-up";

// WALKTHROUGH: the entry point of quote -> estimate -> CRM.
//   POST /api/quote -> insert quote_requests (id q_..., public estimate token, concierge design)
//   -> start(quoteFollowUp, [id]) in workflows/quote-follow-up.ts, which fans out to the CRM sync
//      (lib/crm.ts -> crm-mock/worker.js) and the estimate (priced from the design, no model).
// The quote id created here is also the CRM's Idempotency-Key, so everything downstream retries safely.
const MAX_BODY_BYTES = 16_384;
const QuoteSchema = z.object({
  tenantId: z.string().min(3).max(40).regex(/^[A-Za-z0-9_-]+$/, "Unknown business."),
  service: z.string().trim().max(80).optional(),
  message: z.string().trim().max(800).optional(),
  // Contact details are the visitor's own and are validated by ContactSchema below.
  name: z.string().max(200).optional(),
  phone: z.string().max(80).optional(),
  email: z.string().max(200).optional(),
  address: z.string().max(400).optional(),
  mediaIds: z.array(z.string().regex(/^m_[a-z0-9]+$/)).max(4).optional(),
  design: z.record(z.string().max(20), z.unknown()).refine((o) => Object.keys(o).length <= 12, "Invalid design.").optional(), // designer concierge selections, validated by parseDesign
  idempotencyKey: z.string().optional(), // one per submission; repeats return the first quote (lib/quote-idempotency.ts)
  company: z.string().optional(), // honeypot
});

/**
 * Public quote endpoint for every tenant site.
 * Defense in layers: Firewall rate limit (per IP, on this path) -> BotID -> honeypot -> schema.
 * Then: save the lead first, attach its photos, and only then start the durable
 * workflow. If the workflow can't start, the lead is still in the dashboard.
 */
export async function POST(req: Request) {
  // The form sends well under 4 KB of JSON; refuse anything large before parsing it.
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return NextResponse.json({ error: "That request is too large." }, { status: 413 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Please check the form." }, { status: 400 });
  const tenantId = typeof body?.tenantId === "string" ? body.tenantId : null;

  const verdict = await checkBotId();
  if (verdict.isBot) {
    await query("insert into bot_blocks (tenant_id, reason) values ($1, $2)", [tenantId, "botid"]).catch(() => undefined);
    return NextResponse.json({ error: "We couldn't accept this request. Please call us instead." }, { status: 403 });
  }

  const parsed = QuoteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Please check the form." }, { status: 400 });
  }
  const q = parsed.data;
  if (q.company) {
    await query("insert into bot_blocks (tenant_id, reason) values ($1, $2)", [q.tenantId, "honeypot"]).catch(() => undefined);
    return NextResponse.json({ ok: true }); // look successful to the bot
  }

  const tenant = await one<{ id: string; trade: string; business_name: string }>(
    "select t.id, t.trade, t.business_name from tenants t where t.id = $1 and exists (select 1 from site_versions v where v.tenant_id = t.id and v.status = 'published')",
    [q.tenantId],
  );
  if (!tenant) return NextResponse.json({ error: "This business isn't accepting requests yet." }, { status: 404 });

  // Only keep a known published service label.
  const live = await one<{ content_json: { services?: { name: string }[] } }>(
    "select content_json from site_versions where tenant_id = $1 and status = 'published' order by published_at desc limit 1",
    [tenant.id],
  );
  const service = live?.content_json?.services?.find((item) => item.name === q.service)?.name ?? null;

  // The visitor's own details, validated here whatever the browser checked. Nothing is substituted.
  const checked = ContactSchema.safeParse({ name: q.name ?? "", phone: q.phone ?? "", email: q.email ?? "", address: q.address ?? "" });
  if (!checked.success) return NextResponse.json({ error: checked.error.issues[0]?.message ?? "Please check your contact details." }, { status: 400 });
  const contact = checked.data;

  // Concierge selections: clean them (bad fields fall back to defaults) and only keep
  // them for a landscaping site. The estimate is then priced from these, not re-guessed.
  const design = q.design && treatmentFor(tenant) === "landscaping" ? parseDesign(q.design) : null;

  // The id doubles as the CRM Idempotency-Key (lib/crm.ts). The estimate token is the
  // customer's unguessable link to /e/<token>. Design is stored as JSON so the workflow
  // can reprice from it later instead of trusting a number from the browser.
  // A repeat of the same submission (double-click, retry, back button) carries the same key
  // and gets the first quote back: no second quote, photo attach, workflow run or CRM lead.
  const token = newEstimateToken();
  const saved = await createQuoteOnce({
    tenantId: tenant.id, name: contact.name, phone: contact.phone, email: contact.email, service, message: q.message || null,
    token, address: contact.address, design, idempotencyKey: parseIdempotencyKey(q.idempotencyKey ?? req.headers.get("idempotency-key")),
  });
  const id = saved.id;
  if (!saved.created) return NextResponse.json({ ok: true, id, token: saved.token, duplicate: true });
  let photos = 0;
  if (q.mediaIds?.length) {
    const attached = await query(
      "update media set quote_id = $1 where id = any($2::text[]) and tenant_id = $3 and quote_id is null and kind = 'photo' returning id",
      [id, q.mediaIds, tenant.id],
    );
    photos = attached.length;
    // Keep the order the customer chose; the first photo is the one that gets redrawn.
    await Promise.all(q.mediaIds.map((mid, i) => query("update media set sort = $2 where id = $1 and quote_id = $3", [mid, i, id])));
  }
  await logEvent(id, "received", photos ? `${photos} photo${photos === 1 ? "" : "s"} attached` : undefined);

  // Saving first, starting second: the workflow does the slow and fallible work
  // (CRM, estimate), so a failure there must never lose the lead.
  try {
    const run = await start(quoteFollowUp, [id]);
    await query("update quote_requests set workflow_run_id = $1 where id = $2", [run.runId, id]);
  } catch (err) {
    // The lead is already saved; the dashboard shows it and the owner can still act.
    // Mark the estimate failed so the customer's page stops waiting and says the owner will call.
    await query("update quote_requests set estimate_status = 'failed' where id = $1", [id]);
    await logEvent(id, "workflow_start_failed", err instanceof Error ? err.message.slice(0, 160) : undefined);
  }
  return NextResponse.json({ ok: true, id, token });
}
