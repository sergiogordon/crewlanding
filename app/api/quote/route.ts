import { NextResponse } from "next/server";
import { checkBotId } from "botid/server";
import { z } from "zod";
import { start } from "workflow/api";
import { query, one, newId } from "@/lib/db";
import { logEvent } from "@/lib/leads";
import { SAMPLE_QUOTE } from "@/lib/sample-quote";
import { quoteFollowUp } from "@/workflows/quote-follow-up";

const QuoteSchema = z.object({
  tenantId: z.string().min(3).max(40),
  service: z.string().trim().max(80).optional(),
  company: z.string().optional(), // honeypot
});

/**
 * Public quote endpoint for every tenant site.
 * Defense in layers: Firewall rate limit (per IP, on this path) -> BotID -> honeypot -> schema.
 * Then: save the lead first, then start the durable follow-up workflow.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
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

  const tenant = await one<{ id: string }>(
    "select t.id from tenants t where t.id = $1 and exists (select 1 from site_versions v where v.tenant_id = t.id and v.status = 'published')",
    [q.tenantId],
  );
  if (!tenant) return NextResponse.json({ error: "This business isn't accepting requests yet." }, { status: 404 });

  // Only keep a known published service label. Contact data comes from the fixture.
  const live = await one<{ content_json: { services?: { name: string }[] } }>(
    "select content_json from site_versions where tenant_id = $1 and status = 'published' order by published_at desc limit 1",
    [tenant.id],
  );
  const service = live?.content_json?.services?.find((item) => item.name === q.service)?.name ?? null;
  const id = newId("q");
  await query(
    `insert into quote_requests (id, tenant_id, name, phone, email, service, message) values ($1,$2,$3,$4,$5,$6,$7)`,
    [id, tenant.id, SAMPLE_QUOTE.name, SAMPLE_QUOTE.phone, null, service, SAMPLE_QUOTE.message],
  );
  await logEvent(id, "received");

  try {
    const run = await start(quoteFollowUp, [id]);
    await query("update quote_requests set workflow_run_id = $1 where id = $2", [run.runId, id]);
  } catch (err) {
    // The lead is already saved; the dashboard shows it and the owner can still act.
    await logEvent(id, "workflow_start_failed", err instanceof Error ? err.message.slice(0, 160) : undefined);
  }
  return NextResponse.json({ ok: true, id });
}
