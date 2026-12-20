import { before, test } from "node:test";
import assert from "node:assert/strict";

process.env.PGLITE_DIR = "memory://";
delete process.env.DATABASE_URL;
delete process.env.POSTGRES_URL;
(process.env as Record<string, string>).NODE_ENV = "test";

let db: typeof import("../lib/db");
let submit: typeof import("../lib/quotes/submit");

before(async () => {
  db = await import("../lib/db");
  submit = await import("../lib/quotes/submit");
  await db.query(
    `insert into media (id, tenant_id, kind, url, content_type, data, eve_visitor) values
      ('m_eve1','t_demo_brazos','photo','/api/media/m_eve1','image/jpeg','AAAA','visitor-a'),
      ('m_eve2','t_demo_brazos','photo','/api/media/m_eve2','image/jpeg','AAAA','visitor-a'),
      ('m_idle','t_demo_brazos','photo','/api/media/m_idle','image/jpeg','AAAA','visitor-a')`,
  );
});

// Mirrors the flood guard in app/api/quote/upload/route.ts.
const pending = async () =>
  (await db.one<{ n: number }>(
    "select count(*)::int as n from media where tenant_id = 't_demo_brazos' and quote_id is null and submitted_at is null and kind = 'photo' and created_at > now() - make_interval(mins => 15)",
  ))?.n;

test("Eve photos that went into a quote stop counting toward the unattached-upload cap", async () => {
  assert.equal(await pending(), 3);
  const result = await submit.submitQuote({
    tenantId: "t_demo_brazos", name: "Pat Doe", phone: "979-555-0100", address: "1 Main St",
    mediaIds: ["m_eve1", "m_eve2"], evePhotoVisitor: "visitor-a", idempotencyKey: null,
  }, async () => ({ runId: "test" }));
  assert.ok(result.ok, JSON.stringify(result));
  // The originals stay reusable for later designs in this chat...
  const originals = await db.query<{ id: string; quote_id: string | null }>("select id, quote_id from media where id in ('m_eve1','m_eve2')");
  assert.ok(originals.every((row) => row.quote_id === null));
  // ...but only the photo that was never submitted is still counted.
  assert.equal(await pending(), 1);
});
