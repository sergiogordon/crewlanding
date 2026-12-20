import { before, test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_DESIGN } from "../lib/design/design";
import { eveDesignKey } from "../lib/design/eve-design-key";

process.env.PGLITE_DIR = "memory://";
delete process.env.DATABASE_URL;
delete process.env.POSTGRES_URL;
(process.env as Record<string, string>).NODE_ENV = "test";
process.env.AUTH_SECRET ??= "test-secret-test-secret-test-secret-00";

let db: typeof import("../lib/db");
let eve: typeof import("../lib/rendering/eve-concept");
let store: typeof import("../lib/rendering/concept-store");
let estimateToken = "";
const tenant = "t_demo_brazos";

before(async () => {
  db = await import("../lib/db");
  eve = await import("../lib/rendering/eve-concept");
  store = await import("../lib/rendering/concept-store");
  const { submitQuote } = await import("../lib/quotes/submit");
  await db.query(
    `insert into media (id, tenant_id, kind, url, content_type, data, eve_visitor) values
      ('m_yard','t_demo_brazos','photo','/api/media/m_yard','image/jpeg','AAAA','visitor-a'),
      ('m_other','t_demo_brazos','photo','/api/media/m_other','image/jpeg','AAAA','visitor-a')`,
  );
  await db.query(
    `insert into media (id, tenant_id, kind, url, content_type, data) values
      ('rd_first','t_demo_brazos','render','/api/media/rd_first','image/jpeg','AAAA'),
      ('concept_eve_one','t_demo_brazos','render','/api/media/concept_eve_one','image/jpeg','AAAA'),
      ('concept_eve_two','t_demo_brazos','render','/api/media/concept_eve_two','image/jpeg','AAAA')`,
  );
  const result = await submitQuote({
    tenantId: tenant, name: "Pat Doe", phone: "979-555-0100", address: "1 Main St",
    design: DEFAULT_DESIGN, mediaIds: ["m_yard"], evePhotoVisitor: "visitor-a", idempotencyKey: null,
  }, async () => ({ runId: "test" }));
  assert.ok(result.ok);
  estimateToken = result.token;
});

const edit = (mediaId: string, fromMediaId: string, instructions: string, photoId = "m_yard", visitor = "visitor-a") =>
  eve.signEveConcept({ tenant, visitor, photoId, mediaId, fromMediaId, instructions, designKey: eveDesignKey(DEFAULT_DESIGN) });

test("in-chat image edits are saved on the estimate in order, once", async () => {
  const tokens = [await edit("concept_eve_one", "rd_first", "Add a stone border"), await edit("concept_eve_two", "concept_eve_one", "Make the mulch darker")];
  const quote = (await db.one<{ id: string; tenant_id: string; org_id: string; concierge_design: null }>(
    "select q.id, q.tenant_id, t.org_id, null as concierge_design from quote_requests q join tenants t on t.id = q.tenant_id where q.token = $1", [estimateToken]))!;
  assert.deepEqual(await eve.attachEveConcepts(estimateToken, tokens, "visitor-a"), { attached: 2, saved: 2 });
  assert.deepEqual(await eve.attachEveConcepts(estimateToken, tokens, "visitor-a"), { attached: 0, saved: 2 }, "repeats confirm existing edits without inserting again");
  const edits = (await store.conceptVersions(quote)).filter((version) => version.kind === "edit");
  assert.deepEqual(edits.map((version) => [version.url, version.instructions, version.status]), [
    ["/api/media/concept_eve_one", "Add a stone border", "ready"],
    ["/api/media/concept_eve_two", "Make the mulch darker", "ready"],
  ]);
  assert.match(edits[0].sourceId ?? "", /^eve:m_[0-9a-f]{32}$/);
  assert.equal(edits[1].sourceId, edits[0].id, "the second edit chains from the first");
});

test("another browser, or a photo that isn't on the quote, can't add images", async () => {
  const before = (await db.one<{ n: number }>("select count(*)::int as n from quote_concept_edits"))!.n;
  assert.deepEqual(await eve.attachEveConcepts(estimateToken, [await edit("concept_eve_two", "rd_first", "x", "m_yard", "visitor-b")], "visitor-b"), { attached: 0, saved: 0 });
  assert.deepEqual(await eve.attachEveConcepts(estimateToken, [await edit("concept_eve_two", "rd_first", "x", "m_yard")], "visitor-b"), { attached: 0, saved: 0 });
  assert.deepEqual(await eve.attachEveConcepts(estimateToken, [await edit("rd_first", "concept_eve_one", "x", "m_other")], "visitor-a"), { attached: 0, saved: 0 });
  assert.equal(await eve.attachEveConcepts("nosuchestimatetoken0000", [await edit("concept_eve_one", "rd_first", "x")], "visitor-a"), null);
  assert.equal((await db.one<{ n: number }>("select count(*)::int as n from quote_concept_edits"))!.n, before);
});

test("a changed quote cannot inherit old design edits even when it uses the same yard photo", async () => {
  const { submitQuote } = await import("../lib/quotes/submit");
  const changed = { ...DEFAULT_DESIGN, mulch: "black" as const, area: 420 };
  const result = await submitQuote({
    tenantId: tenant, design: changed, mediaIds: ["m_yard"], evePhotoVisitor: "visitor-a", idempotencyKey: null,
  }, async () => ({ runId: "test" }));
  assert.ok(result.ok);
  const stale = await edit("concept_eve_one", "rd_first", "Add a stone border");
  assert.deepEqual(await eve.attachEveConcepts(result.token, [stale], "visitor-a"), { attached: 0, saved: 0 });
  const fresh = await eve.signEveConcept({ tenant, visitor: "visitor-a", photoId: "m_yard", mediaId: "concept_eve_two",
    fromMediaId: "rd_first", instructions: "Use the new design", designKey: eveDesignKey(changed) });
  assert.deepEqual(await eve.attachEveConcepts(result.token, [stale, fresh], "visitor-a"), { attached: 1, saved: 1 });
  assert.equal((await db.one<{ n: number }>("select count(*)::int as n from quote_concept_edits where quote_id = $1", [result.id]))?.n, 1);
  assert.deepEqual(await eve.attachEveConcepts(estimateToken, [stale], "visitor-a"), { attached: 0, saved: 1 });
});
