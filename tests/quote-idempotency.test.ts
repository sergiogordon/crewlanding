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

test("a quote retry cannot overwrite the image model chosen for the original workflow", async () => {
  const key = "key-image-model-test";
  const first = await idem.createQuoteOnce({ ...quote("tq1", key), imageModel: "openai/gpt-image-2.6-flare" });
  const repeat = await idem.createQuoteOnce({ ...quote("tq1", key), imageModel: "google/gemini-nano-banana-3" });
  assert.equal(repeat.id, first.id);
  assert.equal((await q.one<{ requested_image_model: string }>("select requested_image_model from quote_requests where id = $1", [first.id]))?.requested_image_model, "openai/gpt-image-2.6-flare");
});

test("interrupted start and lost response recover one workflow across retries", async () => {
  const { HookConflictError } = await import("workflow/errors");
  const { id } = await idem.createQuoteOnce(quote("tq1", "key-recover-start"));
  await q.query("update quote_requests set workflow_claimed_at=now() where id=$1", [id]);
  await assert.rejects(idem.startQuoteOnce(id, async () => { throw Error("offline"); }));
  const owners = new Set<string>();
  const retry = () => idem.startQuoteOnce(id, async ({ token, minRetention }) => {
    assert.ok(minRetention > 0);
    if (owners.has(token)) throw new HookConflictError(token, "wrun_saved", { kind: "start" });
    owners.add(token);
    throw Error("response lost");
  });
  await assert.rejects(retry(), /response lost/);
  await Promise.all(Array.from({ length: 5 }, retry));
  assert.equal(owners.size, 1);
  assert.deepEqual(await q.one("select workflow_run_id from quote_requests where id=$1", [id]), { workflow_run_id: "wrun_saved" });
  await idem.startQuoteOnce(id, async () => assert.fail("already started"));
});

test("inbox failure leaves a site visit retryable and repeats deliver once", async () => {
  const { POST } = await import("../app/api/estimate/[token]/accept/route");
  const { id, token } = await idem.createQuoteOnce(quote("tq1", null));
  await q.query("update quote_requests set estimate_status='sent' where id=$1", [id]);
  const accept = () => POST(new Request("https://example.test"), { params: Promise.resolve({ token }) });
  await q.query("alter table outbox add constraint offline check (kind <> 'accepted')");
  await assert.rejects(accept(), /offline/);
  await q.query("alter table outbox drop constraint offline");
  assert.deepEqual(await q.one("select accepted_at from quote_requests where id=$1", [id]), { accepted_at: null });
  for (const res of await Promise.all([accept(), accept()])) assert.equal(res.status, 200);
  assert.equal((await q.query("select id from outbox where quote_id=$1 and kind='accepted'", [id])).length, 1);
});

test("regular landscaping quotes ignore demo designs at submission and execution", async () => {
  process.env.AI_FORCE_FALLBACK = "1";
  const { submitQuote } = await import("../lib/quotes/submit");
  const { DEFAULT_DESIGN } = await import("../lib/design/design");
  const { scopeFromPhotos } = await import("../workflows/steps/estimate");
  await q.query("insert into site_versions (id, tenant_id, content_json, status, source, published_at) values ('vq','tq1','{}','published','seed',now())");
  const result = await submitQuote({
    tenantId: "tq1", name: "Test", phone: "5555550100", address: "Test Road", email: "test@example.org",
    design: DEFAULT_DESIGN, idempotencyKey: null,
  }, async () => ({ runId: "test" }));
  assert.ok(result.ok);
  assert.deepEqual(await q.one("select concierge_design from quote_requests where id=$1", [result.id]), { concierge_design: null });
  await q.query("update quote_requests set concierge_design=$2 where id=$1", [result.id, JSON.stringify(DEFAULT_DESIGN)]);
  await scopeFromPhotos(result.id);
  assert.equal((await q.query("select 1 from estimates where quote_id=$1 and source <> 'design'", [result.id])).length, 1);
});

test("preview diagnostics reject unauthenticated reads and starts", async () => {
  const { GET } = await import("../app/api/admin/selftest/route");
  for (const suffix of ["?async=1", "?id=example"]) {
    assert.equal((await GET(new Request("https://example.test/" + suffix))).status, 401);
  }
});
