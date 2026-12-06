// POST /api/quote idempotency: the same key yields one quote, however the repeats arrive.
import { test, before } from "node:test";
import assert from "node:assert/strict";

process.env.PGLITE_DIR = "memory://";
delete process.env.DATABASE_URL;
delete process.env.POSTGRES_URL;
(process.env as Record<string, string>).NODE_ENV = "test";

let q: typeof import("../lib/db");
let idem: typeof import("../lib/quote-idempotency");

before(async () => {
  q = await import("../lib/db");
  idem = await import("../lib/quote-idempotency");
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
