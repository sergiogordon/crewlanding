import { before, test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_DESIGN, priceDesign } from "../lib/design/design";

process.env.PGLITE_DIR = "memory://";
delete process.env.DATABASE_URL;
delete process.env.POSTGRES_URL;
(process.env as Record<string, string>).NODE_ENV = "test";

let db: typeof import("../lib/db");
let rev: typeof import("../lib/rendering/revisions");
const rootToken = "revisionquotetoken000000001";
const otherToken = "revisionquotetoken000000002";
const workingToken = "revisionquotetoken000000003";
const alternateToken = "revisionquotetoken000000004";

before(async () => {
  db = await import("../lib/db");
  rev = await import("../lib/rendering/revisions");
  const rows = [
    ["q_rev", "t_demo_brazos", rootToken, "sent"],
    ["q_other", "t_demo_cedar", otherToken, "sent"],
    ["q_working", "t_demo_brazos", workingToken, "working"],
    ["q_alternate", "t_demo_brazos", alternateToken, "sent"],
  ];
  for (const [id, tenant, token, stage] of rows) {
    await db.query(
      "insert into quote_requests (id, tenant_id, name, phone, token, estimate_status) values ($1,$2,'','',$3,$4)",
      [id, tenant, token, stage],
    );
  }
  await db.query("insert into estimates (quote_id, tenant_id, draft, pricing) values ('q_rev','t_demo_brazos','{\"summary\":\"original\"}'::jsonb,'{\"low\":725,\"high\":920}'::jsonb)");
  await db.query(
    `insert into media (id, tenant_id, quote_id, kind, url, content_type, sort) values
      ('m_own','t_demo_brazos','q_rev','photo','/api/media/m_own','image/jpeg',1),
      ('m_other','t_demo_brazos','q_alternate','photo','/api/media/m_other','image/jpeg',0),
      ('r_original','t_demo_brazos','q_rev','render','https://assets.example/original.jpg','image/jpeg',0),
      ('rd_own','t_demo_brazos',null,'render','https://assets.example/revision.jpg','image/jpeg',0),
      ('rd_other','t_demo_cedar',null,'render','https://assets.example/not-yours.jpg','image/jpeg',0)`,
  );
});

test("only a finished eligible estimate token can fetch revisions and the original photo is quote-scoped", async () => {
  const quote = (await rev.revisionQuote(rootToken))!;
  assert.equal(quote.id, "q_rev");
  assert.equal(rev.revisionBase(quote), null);
  assert.equal((await rev.revisionPhoto(quote))?.id, "m_own");
  assert.equal(await rev.revisionQuote(otherToken), null);
  assert.equal(await rev.revisionQuote(workingToken), null);
  assert.equal(await rev.revisionQuote("bogus"), null);
  assert.equal((await rev.revisionPhoto((await rev.revisionQuote(alternateToken))!))?.id, "m_other");
});

test("revisions keep the initial estimate and prior rendering, and retries do not create another version", async () => {
  const quote = (await rev.revisionQuote(rootToken))!;
  const design = { ...DEFAULT_DESIGN, mulch: "black" as const };
  const saves = await Promise.all(Array.from({ length: 3 }, () => rev.reserveRevision(quote, design, true)));
  assert.equal(saves.filter((result) => result.created).length, 1);
  const first = saves[0].revision!;
  assert.ok(saves.every((result) => result.revision?.id === first.id));
  const wrong = await rev.finishRevision(quote, first.id, { mediaId: "rd_other" });
  assert.equal(wrong?.render.status, "pending");
  const ready = await rev.finishRevision(quote, first.id, { mediaId: "rd_own" });
  assert.equal(ready?.render.url, "https://assets.example/revision.jpg");
  const laterDesign = { ...design, style: "modern" as const };
  const second = await rev.reserveRevision(quote, laterDesign, false);
  assert.equal(second.revision?.render.status, "no_photo");
  assert.deepEqual(second.revision?.pricing, priceDesign(laterDesign));
  assert.equal((await rev.listEstimateRevisions(quote.id))[0].render.url, "https://assets.example/revision.jpg");
  assert.equal((await db.one<{ url: string }>("select url from media where id = 'r_original'"))?.url, "https://assets.example/original.jpg");
  assert.deepEqual((await db.one<{ pricing: object }>("select pricing from estimates where quote_id = 'q_rev'"))?.pricing, { low: 725, high: 920 });
});

test("image edits use only a rendering from this quote and chain from the immediately selected version", async () => {
  const lib = await import("../lib/rendering/concept-store");
  const quote = (await rev.revisionQuote(rootToken))!;
  const other = (await rev.revisionQuote(alternateToken))!;
  assert.equal((await lib.conceptSource(quote, "r_original"))?.id, "r_original");
  assert.equal(await lib.conceptSource(quote, "m_own"), null, "no fallback to unrendered original photos");
  assert.equal(await lib.conceptSource(other, "r_original"), null, "same tenant is not enough");
  const instructions = "Add a low stone wall around both trees.";
  const concurrent = await Promise.all(Array.from({ length: 3 }, () => lib.reserveConceptEdit(quote, "r_original", "r_original", instructions)));
  assert.equal(concurrent.filter((x) => x.created).length, 1);
  const first = concurrent[0].version!;
  assert.equal(first.sourceId, "r_original");
  assert.equal(await lib.conceptSource(quote, first.id), null, "an unfinished revision cannot become a source");
  const rejected = await lib.finishConceptEdit(quote, first.id, { mediaId: "rd_other" });
  assert.equal(rejected?.status, "pending", "an output from another tenant is not attached");
  const ready = await lib.finishConceptEdit(quote, first.id, { mediaId: "rd_own" });
  assert.equal(ready?.status, "ready");
  const source = (await lib.conceptSource(quote, first.id))!;
  assert.equal(source.id, "rd_own");
  const second = await lib.reserveConceptEdit(quote, first.id, source.id, "Make the stone wall a lighter gray.");
  assert.equal(second.version?.sourceId, first.id);
  await lib.finishConceptEdit(quote, second.version!.id, { reason: "Render unavailable" });
  const history = await lib.conceptVersions(quote);
  assert.equal(history.find((item) => item.id === "r_original")?.url, "https://assets.example/original.jpg");
  assert.equal(history.find((item) => item.id === first.id)?.url, "https://assets.example/revision.jpg");
  assert.equal(history.find((item) => item.id === second.version!.id)?.status, "unavailable");
  assert.equal((await db.one<{ pricing: { low: number } }>("select pricing from estimates where quote_id = 'q_rev'"))?.pricing.low, 725);
});

test("a landscape revision prompt preserves the selected render and passes the requested localized edit", async () => {
  const { conceptEditPrompt } = await import("../lib/rendering/concepts");
  const prompt = conceptEditPrompt("Add a low stone wall around the flower bed and both trees.");
  assert.match(prompt, /It is the before image/);
  assert.match(prompt, /Apply only the requested local changes/);
  assert.match(prompt, /Add a low stone wall around the flower bed and both trees/);
});

test("a local quote rendering can resolve its cache alias but not another business or quote", async () => {
  const { loadMediaBytes } = await import("../lib/rendering/media");
  const base64 = Buffer.from([1, 7, 23]).toString("base64");
  await db.query(
    `insert into media (id, tenant_id, quote_id, kind, url, content_type, data) values
      ('rd_cache','t_demo_brazos',null,'render','/api/media/rd_cache','image/jpeg',$1),
      ('rd_private','t_demo_brazos','q_alternate','render','/api/media/rd_private','image/jpeg',$1),
      ('rd_foreign','t_demo_cedar',null,'render','/api/media/rd_foreign','image/jpeg',$1),
      ('r_cache','t_demo_brazos','q_rev','render','/api/media/rd_cache','image/jpeg',null),
      ('r_private','t_demo_brazos','q_rev','render','/api/media/rd_private','image/jpeg',null),
      ('r_foreign','t_demo_brazos','q_rev','render','/api/media/rd_foreign','image/jpeg',null)`, [base64]);
  assert.deepEqual(await loadMediaBytes("r_cache"), { bytes: Uint8Array.of(1, 7, 23), contentType: "image/jpeg" });
  assert.equal(await loadMediaBytes("r_private"), null);
  assert.equal(await loadMediaBytes("r_foreign"), null);
});

test("same-image same-text retries coalesce, but changing models makes a different revision", async () => {
  const lib = await import("../lib/rendering/concept-store");
  const quote = (await rev.revisionQuote(rootToken))!;
  const instructions = "Add yellow flowers beside the path.";
  const first = await lib.reserveConceptEdit(quote, "r_original", "r_original", instructions, "openai/gpt-image-2.6-flare");
  assert.ok(first.created && first.version);
  const repeat = await lib.reserveConceptEdit(quote, "r_original", "r_original", instructions, "openai/gpt-image-2.6-flare");
  assert.equal(repeat.version?.id, first.version.id);
  await lib.finishConceptEdit(quote, first.version.id, { reason: "No image from the selected model." });
  const alternate = await lib.reserveConceptEdit(quote, "r_original", "r_original", instructions, "google/gemini-nano-banana-3");
  assert.ok(alternate.created && alternate.version);
  assert.notEqual(alternate.version.id, first.version.id);
});
