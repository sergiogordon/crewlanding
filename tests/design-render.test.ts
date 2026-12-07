// The concierge design drawn on the visitor's own photo: prompt, fallback, cache.
import { test, before } from "node:test";
import assert from "node:assert/strict";

process.env.PGLITE_DIR = "memory://";
delete process.env.DATABASE_URL;
delete process.env.POSTGRES_URL;
delete process.env.BLOB_READ_WRITE_TOKEN;
(process.env as Record<string, string>).NODE_ENV = "test";

let q: typeof import("../lib/db");
let dr: typeof import("../lib/estimate/design-render");
let d: typeof import("../lib/concierge/design");

before(async () => {
  q = await import("../lib/db");
  dr = await import("../lib/estimate/design-render");
  d = await import("../lib/concierge/design");
  for (const id of ["tr1", "tr2"]) {
    await q.query("insert into tenants (id, slug, business_name, trade, service_area, phone, org_id) values ($1,$1,'B','landscaping','Waco','555-0100','org_r')", [id]);
  }
});

const PHOTO = { bytes: new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3, 4, 5, 6, 7, 8, 9]), contentType: "image/jpeg" };
const OTHER_PHOTO = { bytes: new Uint8Array([0xff, 0xd8, 0xff, 9, 9, 9, 9, 9, 9, 9, 9, 9]), contentType: "image/jpeg" };
const RESULT = { bytes: new Uint8Array([0xff, 0xd8, 0xff, 7, 7, 7, 7]), contentType: "image/jpeg" };
const design = (patch: Partial<import("../lib/concierge/design").Design> = {}) => d.applyPatch(d.DEFAULT_DESIGN, patch);

function deps(edit: (model: string) => Promise<typeof RESULT | null>, over: Partial<import("../lib/estimate/design-render").RenderDeps> = {}) {
  const calls: string[] = [];
  return {
    calls,
    deps: {
      available: () => true,
      budgetLeft: async () => 10,
      edit: async (model: string) => { calls.push(model); return edit(model); },
      models: () => ["primary/image", "fallback/image"],
      checkYard: async () => "yard" as const,
      maxInputPx: 1280,
      timeoutMs: 1000,
      ...over,
    },
  };
}
const input = (tenantId: string, over: Record<string, unknown> = {}) => ({ photo: PHOTO, design: design(), tenantId, orgId: "org_r", ...over });

test("the prompt carries the exact materials, edging, plants, stone and size", () => {
  const p = d.buildRenderPrompt(design({ mulch: "black", stones: 3, planting: "roses", color: 3, area: 400, edge: 80 }));
  for (const must of ["black dyed mulch", "cobble", "4 to 8 in", "shrub roses", "chopped-limestone edging, about 80 ft", "400 sq ft", "full seasonal flower color"]) {
    assert.ok(p.includes(must), `missing: ${must}`);
  }
  const modern = d.buildRenderPrompt(design({ style: "modern", planting: "hedge" }));
  assert.ok(modern.includes("steel edging") && modern.includes("ornamental grasses") && modern.includes("clipped evergreen hedge"));
  assert.ok(!modern.includes("limestone"));
  assert.ok(d.buildRenderPrompt(design({ mulch: "cedar" })).includes("cedar"));
  assert.ok(d.buildRenderPrompt(design({ style: "artist" })).includes("garden-art"));
});

test("the estimate's render prompt is the same prompt the preview uses", () => {
  const dsn = design({ mulch: "black", stones: 3 });
  assert.equal(d.conciergeDraft(dsn).renderPrompt, d.buildRenderPrompt(dsn));
});

test("the cache key follows the photo, the design and the business, not unrelated fields", () => {
  const k = (over: Record<string, unknown> = {}) => dr.renderCacheKey({ tenantId: "tr1", photoBytes: PHOTO.bytes, design: design(), ...over });
  assert.equal(k(), k());
  assert.equal(k({ design: { ...design(), area: undefined, edge: undefined } }), k(), "default sizes resolve to the same key");
  assert.notEqual(k({ design: design({ mulch: "black" }) }), k());
  assert.notEqual(k({ design: design({ area: 400 }) }), k());
  assert.notEqual(k({ photoBytes: OTHER_PHOTO.bytes }), k());
  assert.notEqual(k({ tenantId: "tr2" }), k());
});

test("a drawing is stored once; the second ask is a cache hit with no model call", async () => {
  const a = deps(async () => RESULT);
  const first = await dr.renderDesignOnPhoto(input("tr1"), a.deps);
  assert.equal(first.status, "ready");
  assert.equal(first.status === "ready" && first.cached, false);
  const b = deps(async () => { throw new Error("must not be called"); });
  const again = await dr.renderDesignOnPhoto(input("tr1"), b.deps);
  assert.equal(b.calls.length, 0);
  assert.equal(again.status === "ready" && again.cached, true);
  assert.equal(again.status === "ready" && first.status === "ready" && again.url, first.status === "ready" && first.url, "preview and estimate get the same image");
  // A different business, photo or design draws its own.
  const other = deps(async () => RESULT);
  await dr.renderDesignOnPhoto(input("tr2"), other.deps);
  await dr.renderDesignOnPhoto(input("tr1", { photo: OTHER_PHOTO }), other.deps);
  await dr.renderDesignOnPhoto(input("tr1", { design: design({ mulch: "black" }) }), other.deps);
  assert.equal(other.calls.length, 3);
});

test("the fallback model draws when the primary fails or returns no image", async () => {
  const boom = deps(async (m) => { if (m === "primary/image") throw new Error("provider down"); return RESULT; });
  const r1 = await dr.renderDesignOnPhoto(input("tr1", { design: design({ style: "modern" }) }), boom.deps);
  assert.deepEqual(boom.calls, ["primary/image", "fallback/image"]);
  assert.equal(r1.status === "ready" && r1.model, "fallback/image");
  const empty = deps(async (m) => (m === "primary/image" ? null : RESULT));
  const r2 = await dr.renderDesignOnPhoto(input("tr1", { design: design({ style: "artist" }) }), empty.deps);
  assert.equal(r2.status === "ready" && r2.model, "fallback/image");
});

test("when both models fail the result is 'unavailable', nothing is stored, and a retry can succeed", async () => {
  const dsn = design({ mulch: "cedar", stones: 4 });
  const bad = deps(async () => { throw Object.assign(new Error("slow"), { name: "TimeoutError" }); });
  const r = await dr.renderDesignOnPhoto(input("tr1", { design: dsn }), bad.deps);
  assert.equal(r.status, "unavailable");
  assert.match(r.status === "unavailable" ? r.reason : "", /too long/);
  assert.equal(bad.calls.length, 2, "one fallback, no more");
  const key = dr.renderCacheKey({ tenantId: "tr1", photoBytes: PHOTO.bytes, design: dsn });
  assert.equal((await q.query("select 1 from media where id = $1", [dr.cacheMediaId(key)])).length, 0);
  const good = deps(async () => RESULT);
  assert.equal((await dr.renderDesignOnPhoto(input("tr1", { design: dsn }), good.deps)).status, "ready");
});

test("no gateway, no budget, or the hourly cap: unavailable without calling a model", async () => {
  const dsn = design({ color: 0, stones: 1, area: 777 });
  const none = deps(async () => RESULT, { available: () => false });
  assert.equal((await dr.renderDesignOnPhoto(input("tr1", { design: dsn }), none.deps)).status, "unavailable");
  const broke = deps(async () => RESULT, { budgetLeft: async () => 0 });
  assert.equal((await dr.renderDesignOnPhoto(input("tr1", { design: dsn }), broke.deps)).status, "unavailable");
  assert.equal(none.calls.length + broke.calls.length, 0);

  await q.query("insert into tenants (id, slug, business_name, trade, service_area, phone, org_id) values ('trcap','trcap','B','landscaping','Waco','555-0100','org_r')");
  for (let i = 0; i < dr.FRESH_PREVIEW_CAP_PER_HOUR; i++) {
    await q.query("insert into media (id, tenant_id, kind, url, content_type) values ($1,'trcap','render','/x','image/jpeg')", [`rd_cap${i}`]);
  }
  const capped = deps(async () => RESULT);
  const r = await dr.renderDesignOnPhoto(input("trcap", { capFresh: true }), capped.deps);
  assert.equal(r.status, "unavailable");
  assert.equal(capped.calls.length, 0);
  // The estimate workflow isn't subject to the preview cap.
  assert.equal((await dr.renderDesignOnPhoto(input("trcap"), capped.deps)).status, "ready");
});

test("two simultaneous asks for the same drawing make one model call", async () => {
  const dsn = design({ area: 555 });
  const slow = deps(() => new Promise((res) => setTimeout(() => res(RESULT), 30)));
  const [a, b] = await Promise.all([dr.renderDesignOnPhoto(input("tr1", { design: dsn }), slow.deps), dr.renderDesignOnPhoto(input("tr1", { design: dsn }), slow.deps)]);
  assert.equal(slow.calls.length, 1);
  assert.equal(a.status === "ready" && b.status === "ready" && a.url, b.status === "ready" && b.url);
});

test("the edit prompt preserves the scene and only changes the designed bed", () => {
  const p = d.buildRenderPrompt(design());
  for (const must of ["Change ONLY the ground inside the designed bed", "Preserve the existing scene", "all other existing landscaping", "Do not remove, replace or restyle existing plantings outside the designed bed", "Never invent a different house or yard"]) {
    assert.ok(p.includes(must), `missing: ${must}`);
  }
  assert.ok(dr.editInstruction(design()).includes("recognizably the same photograph"));
  assert.ok(d.RENDER_PROMPT_VERSION >= 3, "old cached renders must not be reused");
  for (const fixture of ["young trees", "posts", "lamp posts", "mailboxes", "do not remove, move or hide any of them", "plantings outside the bed area stay as photographed"]) {
    assert.ok(p.includes(fixture), `missing fixture rule: ${fixture}`);
  }
});

test("a photo that is not a yard is never drawn on, and says why", async () => {
  const flat = { bytes: new Uint8Array([0xff, 0xd8, 0xff, 42, 42, 42, 42, 42, 42, 42, 42]), contentType: "image/jpeg" };
  const none = deps(async () => RESULT, { checkYard: async () => "not_yard" });
  const r = await dr.renderDesignOnPhoto(input("tr1", { photo: flat }), none.deps);
  assert.equal(r.status, "unavailable");
  assert.equal(r.status === "unavailable" && r.code, "not_a_yard");
  assert.match(r.status === "unavailable" ? r.reason : "", /doesn't look like a yard/);
  assert.equal(none.calls.length, 0, "no image model was called");
  const key = dr.renderCacheKey({ tenantId: "tr1", photoBytes: flat.bytes, design: design() });
  assert.equal((await q.query("select 1 from media where id = $1", [dr.cacheMediaId(key)])).length, 0, "nothing stored");
  // The verdict is remembered for the same photo, so the estimate doesn't pay for the check again.
  let asked = 0;
  const again = deps(async () => RESULT, { checkYard: async () => { asked++; return "yard"; } });
  const r2 = await dr.renderDesignOnPhoto(input("tr1", { photo: flat }), again.deps);
  assert.equal(r2.status === "unavailable" && r2.code, "not_a_yard");
  assert.equal(asked, 0);
});

test("if the yard check itself fails or throws, the drawing goes ahead (fail open)", async () => {
  const photo = { bytes: new Uint8Array([0xff, 0xd8, 0xff, 5, 5, 5, 5, 5, 5, 5, 5]), contentType: "image/jpeg" };
  const unknown = deps(async () => RESULT, { checkYard: async () => "unknown" });
  assert.equal((await dr.renderDesignOnPhoto(input("tr1", { photo }), unknown.deps)).status, "ready");
  const photo2 = { bytes: new Uint8Array([0xff, 0xd8, 0xff, 6, 6, 6, 6, 6, 6, 6, 6]), contentType: "image/jpeg" };
  const boom = deps(async () => RESULT, { checkYard: async () => { throw new Error("vision down"); } });
  assert.equal((await dr.renderDesignOnPhoto(input("tr1", { photo: photo2 }), boom.deps)).status, "ready");
});

test("no business name shown to visitors carries '(demo)'", async () => {
  const { displayBusinessName } = await import("../lib/business-name");
  const { DEMO_TENANTS } = await import("../lib/seed");
  assert.equal(displayBusinessName("Brazos Valley Landscaping (demo)"), "Brazos Valley Landscaping");
  assert.equal(displayBusinessName("Acme (Demo) Plumbing"), "Acme Plumbing");
  for (const t of DEMO_TENANTS) assert.ok(!/demo/i.test(t.name), t.name);
  // A row saved earlier with the suffix is cleaned in the page data.
  await q.query("insert into tenants (id, slug, business_name, trade, service_area, phone, org_id) values ('t_old','t-old','Old Name (demo)','landscaping','Waco','555-0100','org_r')");
  await q.query("insert into site_versions (id, tenant_id, content_json, status, source, published_at) values ('v_old','t_old','{}','published','seed', now())");
  const rows = await q.query<{ business_name: string }>("select business_name from tenants where id = 't_old'");
  assert.match(rows[0].business_name, /demo/);
  assert.equal(displayBusinessName(rows[0].business_name), "Old Name");
});

test("a second and third studio concept edit use the previous output, not the starting photo", async () => {
  const original = { ...PHOTO, bytes: new Uint8Array([255, 216, 255, 97, 23, 76]) };
  const planned = design({ mulch: "black", area: 589 });
  const initial = await dr.renderDesignOnPhoto(input("tr1", { photo: original, design: planned }), deps(async () => RESULT).deps);
  assert.equal(initial.status, "ready");
  if (initial.status !== "ready") return;
  let edits = 0;
  const nextDesign = design({ mulch: "black", area: 589, color: 2 });
  const secondImage = { ...RESULT, bytes: new Uint8Array([255, 216, 255, 13, 52, 81]) };
  const a = deps(async () => secondImage, {
    checkYard: async () => { throw new Error("should reuse the original yard validation"); },
    edit: async (_model, photo, prompt) => {
      edits++;
      assert.deepEqual(photo.bytes, RESULT.bytes);
      assert.match(prompt, /Change only these aspects of the planting bed: color\./);
      return secondImage;
    },
  });
  const revised = await dr.renderDesignOnPhoto(input("tr1", { photo: original, design: nextDesign, source: { id: initial.mediaId, image: RESULT, design: planned } }), a.deps);
  assert.equal(revised.status, "ready");
  assert.equal(edits, 1);
  if (revised.status !== "ready") return;
  assert.notEqual(revised.url, initial.url);
  const final = await dr.renderDesignOnPhoto(input("tr1", { photo: original, design: design({ ...nextDesign, stones: 3 }), source: { id: revised.mediaId, image: secondImage, design: nextDesign } }), deps(async () => RESULT, {
    edit: async (_model, photo, prompt) => {
      assert.deepEqual(photo.bytes, secondImage.bytes);
      assert.match(prompt, /Change only these aspects of the planting bed: stones\./);
      return RESULT;
    },
  }).deps);
  assert.equal(final.status, "ready");
  assert.equal((await q.query("select id from media where id in ($1,$2)", [initial.mediaId, revised.mediaId])).length, 2);
});
