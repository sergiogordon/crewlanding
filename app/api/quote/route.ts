import { NextResponse } from "next/server";
import { checkBotId } from "botid/server";
import { z } from "zod";
import { start } from "workflow/api";
import { query, one } from "@/lib/db";
import { logEvent, logEventOnce } from "@/lib/leads";
import { quoteContactSchema } from "@/lib/contact";
import { newEstimateToken } from "@/lib/tokens";
import { treatmentFor } from "@/lib/trades";
import { parseDesign } from "@/lib/concierge/design";
import { formatQuoteServices, MAX_QUOTE_SERVICES, orderedQuoteServices } from "@/lib/quote-services";
import { claimWorkflowStart, createQuoteOnce, parseIdempotencyKey, quoteInitialized } from "@/lib/quote-idempotency";
import { IMAGE_MODEL_IDS, hasImageModelPicker } from "@/lib/estimate/image-models";
import { quoteFollowUp } from "@/workflows/quote-follow-up";

// WALKTHROUGH: the entry point of quote -> estimate -> lead saved for the business.
//   POST /api/quote -> insert quote_requests (id q_..., public estimate token, concierge design)
//   -> start(quoteFollowUp, [id]) in workflows/quote-follow-up.ts, which notifies the owner and builds the
//      estimate (priced from the design, no model). The lead is saved before anything else runs.
const MAX_BODY_BYTES = 16_384;
const QuoteSchema = z.object({
  tenantId: z.string().min(3).max(40).regex(/^[A-Za-z0-9_-]+$/, "Unknown business."),
  service: z.string().trim().max(80).optional(), // older form versions
  services: z.array(z.string().trim().min(1).max(80)).max(MAX_QUOTE_SERVICES).optional(),
  message: z.string().trim().max(800).optional(),
  // Contact details are the visitor's own and are validated against the tenant’s contact rules below.
  name: z.string().max(200).optional(),
  phone: z.string().max(80).optional(),
  email: z.string().max(200).optional(),
  address: z.string().max(400).optional(),
  mediaIds: z.array(z.string().regex(/^m_[a-z0-9]+$/)).max(4).optional(),
  design: z.record(z.string().max(20), z.unknown()).refine((o) => Object.keys(o).length <= 12, "Invalid design.").optional(), // designer concierge selections, validated by parseDesign
  imageModel: z.enum(IMAGE_MODEL_IDS, { error: "Choose an image model from the list." }).optional(),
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

  // Only keep known published service labels, in the order shown in the form.
  const live = await one<{ content_json: { services?: { name: string }[] } }>(
    "select content_json from site_versions where tenant_id = $1 and status = 'published' order by published_at desc limit 1",
    [tenant.id],
  );
  const offered = live?.content_json?.services?.map((item) => item.name) ?? [];
  const requested = q.services ?? (q.service ? [q.service] : []);
  const allowed = orderedQuoteServices(requested, offered);
  const treatment = treatmentFor(tenant);
  if (q.services && allowed.length !== new Set(requested).size) {
    return NextResponse.json({ error: "A selected service is no longer offered. Refresh and try again." }, { status: 400 });
  }
  const service = formatQuoteServices(treatment === "landscaping" ? allowed : allowed.slice(0, 1)) || null;

  // Only the published demo tenant IDs accept blank or sample details.
  const checked = quoteContactSchema(tenant.id).safeParse({ name: q.name ?? "", phone: q.phone ?? "", email: q.email ?? "", address: q.address ?? "" });
  if (!checked.success) return NextResponse.json({ error: checked.error.issues[0]?.message ?? "Please check your contact details." }, { status: 400 });
  const contact = checked.data;

  // Concierge selections: clean them (bad fields fall back to defaults) and only keep
  // them for a landscaping site. The estimate is then priced from these, not re-guessed.
  const design = q.design && treatment === "landscaping" ? parseDesign(q.design) : null;

  if (q.imageModel && (!hasImageModelPicker(tenant.id) || treatment !== "landscaping" || !q.mediaIds?.length)) {
    return NextResponse.json({ error: "Image model selection is only available with a photo in the landscaping demo." }, { status: 400 });
  }

  // The estimate token is the
  // customer's unguessable link to /e/<token>. Design is stored as JSON so the workflow
  // can reprice from it later instead of trusting a number from the browser.
  // A repeat of the same submission (double-click, retry, back button) carries the same key
  // and gets the first quote back: no second quote, photo attach, workflow run or lead.
  const token = newEstimateToken();
  // Slide 3 · Step 2: Save the lead and its estimate token before starting the workflow.
  const saved = await createQuoteOnce({
    tenantId: tenant.id, name: contact.name, phone: contact.phone, email: contact.email || null, service, message: q.message || null,
    token, address: contact.address || null, design, imageModel: q.imageModel, idempotencyKey: parseIdempotencyKey(q.idempotencyKey ?? req.headers.get("idempotency-key")),
  });
  const id = saved.id;
  // Slide 3 · Step 2: Build the browser response with the saved lead ID and estimate token.
  const reply = { ok: true, id, token: saved.token, ...(saved.created ? {} : { duplicate: true }) };
  // A repeat of a finished submission changes nothing. A repeat of an unfinished one (the first
  // request hit an error after saving the quote, or is still running) falls through: every step
  // below is safe to run twice, and only the request that wins the claim starts the workflow.
  if (!saved.created && (await quoteInitialized(id))) return NextResponse.json(reply);
  if (q.mediaIds?.length) {
    await query(
      "update media set quote_id = $1 where id = any($2::text[]) and tenant_id = $3 and quote_id is null and kind = 'photo'",
      [id, q.mediaIds, tenant.id],
    );
    // Keep the order the customer chose; the first photo is the one that gets redrawn.
    await Promise.all(q.mediaIds.map((mid, i) => query("update media set sort = $2 where id = $1 and quote_id = $3", [mid, i, id])));
  }
  const attached = await one<{ n: number }>("select count(*)::int as n from media where quote_id = $1 and kind = 'photo'", [id]);
  const photos = attached?.n ?? 0;
  await logEventOnce(id, "received", photos ? `${photos} photo${photos === 1 ? "" : "s"} attached` : undefined);

  // Saving first, starting second: the workflow does the slow and fallible work
  // (estimate, notification), so a failure there must never lose the lead.
  if (await claimWorkflowStart(id)) {
    try {
      // Slide 3 · Step 2: Start the follow-up workflow with the saved lead ID.
      const run = await start(quoteFollowUp, [id]);
      await query("update quote_requests set workflow_run_id = $1 where id = $2", [run.runId, id]);
    } catch (err) {
      // The lead is already saved; the dashboard shows it and the owner can still act.
      // Mark the estimate failed so the customer's page stops waiting and says the owner will call.
      await query("update quote_requests set estimate_status = 'failed' where id = $1", [id]);
      await logEvent(id, "workflow_start_failed", err instanceof Error ? err.message.slice(0, 160) : undefined);
    }
  }
  // Slide 3 · Step 2: Return the estimate token so the browser can open the estimate page.
  return NextResponse.json(reply);
}
