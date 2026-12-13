// POST /api/quote idempotency: the same key yields one quote, however the repeats arrive.
import { test, before } from "node:test";
import assert from "node:assert/strict";

process.env.PGLITE_DIR = "memory://";
delete process.env.DATABASE_URL;
delete process.env.POSTGRES_URL;
(process.env as Record<string, string>).NODE_ENV = "test";

let q: typeof import("../lib/db");
let idem: typeof import("../lib/quotes/idempotency");

before(async () => {
  q = await import("../lib/db");
  idem = await import("../lib/quotes/idempotency");
  for (const id of ["tq1", "tq2"]) {
    await q.query("insert into tenants (id, slug, business_name, trade, service_area, phone, org_id) values ($1,$1,'B','landscaping','Waco','555-0100','org_q')", [id]);
  }
});

let n = 0;
const quote = (tenantId: string, idempotencyKey: string | null) => ({
  tenantId, name: "Sample", phone: "555-0100", email: null, service: null, message: "hi", address: null, design: { mulch: "black" },
  token: `tok${tenantId}${++n}abcdefghijklmnopqrstuv`.slice(0, 30), idempotencyKey,
});
const count = async (tenantId: string) => (await q.query<{ n: number }>("select count(*)::int as n from quote_requests where tenant_id=$1", [tenantId]))[0].n;

test("keys must be 16-64 url-safe characters", () => {
  const { parseIdempotencyKey: p } = idem;
  assert.equal(p("0b6c1f4e-1c1e-4b7a-9f64-2a1d3c4e5f60"), "0b6c1f4e-1c1e-4b7a-9f64-2a1d3c4e5f60");
  for (const bad of [undefined, null, 5, "", "short", "has space in the key!!", "x".repeat(65), "bad;drop table"]) assert.equal(p(bad), null);
});

test("a repeat with the same key returns the first quote and creates nothing", async () => {
  const key = "key-aaaaaaaaaaaaaaaa";
  const first = await idem.createQuoteOnce(quote("tq1", key));
  const again = await idem.createQuoteOnce(quote("tq1", key));
  assert.equal(first.created, true);
  assert.equal(again.created, false);
  assert.deepEqual([again.id, again.token], [first.id, first.token]);
  assert.equal(await count("tq1"), 1);
});

test("simultaneous double-submit: exactly one quote wins", async () => {
  const key = "key-bbbbbbbbbbbbbbbb";
  const results = await Promise.all(Array.from({ length: 5 }, () => idem.createQuoteOnce(quote("tq2", key))));
  assert.equal(results.filter((r) => r.created).length, 1);
  assert.equal(new Set(results.map((r) => r.id)).size, 1);
  assert.equal(await count("tq2"), 1);
});

test("a new key, a missing key, or another tenant's key makes its own quote", async () => {
  const a = await idem.createQuoteOnce(quote("tq1", "key-cccccccccccccccc"));
  const b = await idem.createQuoteOnce(quote("tq1", "key-dddddddddddddddd"));
  assert.notEqual(a.id, b.id);
  const x = await idem.createQuoteOnce(quote("tq1", null));
  const y = await idem.createQuoteOnce(quote("tq1", null));
  assert.ok(x.created && y.created && x.id !== y.id);
  const other = await idem.createQuoteOnce(quote("tq2", "key-cccccccccccccccc"));
  assert.ok(other.created);
});

test("an unfinished submission can be resumed, and only one request starts its workflow", async () => {
  const first = await idem.createQuoteOnce(quote("tq1", "key-eeeeeeeeeeeeeeee"));
  // The first request saved the quote and then failed: nothing started.
  assert.equal(await idem.quoteInitialized(first.id), false);
  // Five retries arrive together: exactly one may start the workflow.
  const claims = await Promise.all(Array.from({ length: 5 }, () => idem.claimWorkflowStart(first.id)));
  assert.equal(claims.filter(Boolean).length, 1);
  // While that request is working, a later repeat still can't start a second run.
  assert.equal(await idem.claimWorkflowStart(first.id), false);
  await q.query("update quote_requests set workflow_run_id = 'wrun_test' where id = $1", [first.id]);
  assert.equal(await idem.quoteInitialized(first.id), true);
  assert.equal(await idem.claimWorkflowStart(first.id), false);
});

test("a claim that never produced a run goes stale and can be taken again; a recorded failure is final", async () => {
  const a = await idem.createQuoteOnce(quote("tq1", "key-ffffffffffffffff"));
  assert.equal(await idem.claimWorkflowStart(a.id), true);
  await q.query("update quote_requests set workflow_claimed_at = now() - interval '5 minutes' where id = $1", [a.id]);
  assert.equal(await idem.claimWorkflowStart(a.id), true);
  const b = await idem.createQuoteOnce(quote("tq1", "key-gggggggggggggggg"));
  await q.query("update quote_requests set estimate_status = 'failed' where id = $1", [b.id]);
  assert.equal(await idem.quoteInitialized(b.id), true);
  assert.equal(await idem.claimWorkflowStart(b.id), false);
});

test("a quote retry cannot overwrite the image model chosen for the original workflow", async () => {
  const key = "key-image-model-test";
  const first = await idem.createQuoteOnce({ ...quote("tq1", key), imageModel: "openai/gpt-image-2.6-flare" });
  const repeat = await idem.createQuoteOnce({ ...quote("tq1", key), imageModel: "google/gemini-nano-banana-3" });
  assert.equal(repeat.id, first.id);
  assert.equal((await q.one<{ requested_image_model: string }>("select requested_image_model from quote_requests where id = $1", [first.id]))?.requested_image_model, "openai/gpt-image-2.6-flare");
});
