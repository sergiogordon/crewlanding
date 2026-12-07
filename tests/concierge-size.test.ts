// Stated sizes: "400 sq ft" must change the price, the draft's notes and the reply, never just the reply.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyPatch, claimsUnpricedSize, conciergeDraft, conciergeSheetSnapshot, DEFAULT_DESIGN, describeChange, interpret, parseDesign, parseSize,
  priceDesign, sizePatch, type Design,
} from "../lib/concierge/design";
import { priceScope } from "../lib/estimate/pricing";

const ask = (text: string, from: Design = DEFAULT_DESIGN) => applyPatch(from, interpret(text, from).patch);

test("parses areas, dimensions and edge lengths", () => {
  assert.equal(parseSize("make it 400 sq ft").area, 400);
  assert.equal(parseSize("about 1,200 square feet").area, 1200);
  assert.equal(parseSize("400 sqft please").area, 400);
  assert.deepEqual([parseSize("a 20x20 bed").area, parseSize("a 20x20 bed").edge], [400, 80]);
  assert.equal(parseSize("12 ft by 30 ft").area, 360);
  assert.equal(parseSize("12 × 30").area, 360);
  assert.equal(parseSize("use 90 linear ft of edging").edge, 90);
  assert.equal(parseSize("100 ft of edging").edge, 100);
  assert.equal(parseSize("edging is 75 feet").edge, 75);
  assert.deepEqual(parseSize("400 sq ft with 100 ft of edging"), { area: 400, edge: 100, notes: [] });
});

test("text with no size, or with unrelated numbers, parses to nothing", () => {
  for (const t of ["black mulch", "3 in deep", "I have 2 dogs", "stones 4 ft tall", "call me at 555 0100"]) {
    const s = parseSize(t);
    assert.equal(s.area, undefined, t);
    assert.equal(s.edge, undefined, t);
  }
});

test("sizes are clamped and the reply says so", () => {
  const big = parseSize("20000 sq ft");
  assert.equal(big.area, 2000);
  assert.equal(big.notes.length, 1);
  assert.equal(parseSize("10 sq ft").area, 50);
  assert.equal(parseSize("5000 ft of edging").edge, 400);
});

test("the default design is unchanged: the demo range and quantities don't move", () => {
  const p = priceDesign(DEFAULT_DESIGN);
  assert.equal(priceDesign({ mulch: "hardwood", planting: "hedge", color: 1, stones: 2, style: "classic" }).high, p.high);
  const q = Object.fromEntries(p.lines.map((l) => [l.sku, l.qty]));
  assert.deepEqual([q["BED-PREP"], q["MULCH-HW"], q["EDGE-STONE"], q["HEDGE-3G"], q["BLOOM-1G"]], [2.5, 2.25, 60, 14, 12]);
});

test("the live-verified demo quote (black mulch, cobble) is unchanged: $2,250 to $2,950", () => {
  const p = priceDesign({ ...DEFAULT_DESIGN, mulch: "black", stones: 3 });
  assert.deepEqual([p.low, p.high, Math.round(p.materials), Math.round(p.labor), p.laborHours, p.lines.length], [2250, 2950, 1372, 1161, 18.73, 7]);
});

test("400 sq ft prices more material and labor, and scales the edge", () => {
  const base = priceDesign(DEFAULT_DESIGN);
  const d = ask("Can you do this for 400 sq ft?");
  assert.equal(d.area, 400);
  assert.equal(d.edge, 77); // 60 * sqrt(400 / 240)
  const p = priceDesign(d);
  assert.ok(p.materials > base.materials && p.labor > base.labor && p.laborHours > base.laborHours);
  const q = Object.fromEntries(p.lines.map((l) => [l.sku, l.qty]));
  assert.equal(q["BED-PREP"], 4); // 400 sq ft / 100
  assert.equal(q["EDGE-STONE"], 77);
  assert.ok(q["MULCH-HW"] > 3.5);
});

test("an explicit edge wins over the derived one, and a smaller bed costs less", () => {
  const d = ask("400 sq ft with 100 ft of edging");
  assert.deepEqual([d.area, d.edge], [400, 100]);
  assert.ok(priceDesign(ask("just 100 sq ft")).subtotal < priceDesign(DEFAULT_DESIGN).subtotal);
});

test("size and design asks combine, and the reply names the priced quantities", () => {
  const before = DEFAULT_DESIGN;
  const r = interpret("black mulch for a 20x20 bed", before);
  const after = applyPatch(before, r.patch);
  assert.equal(after.mulch, "black");
  const said = describeChange(before, after);
  assert.match(said, /400 sq ft/);
  assert.match(said, /80 ft of edging/);
});

test("the estimate draft states the quantities actually priced, and reconciles with the concierge", () => {
  const d = ask("black mulch, 400 sq ft");
  const draft = conciergeDraft(parseDesign(JSON.parse(JSON.stringify(d)))!);
  assert.ok(draft.observations.some((o) => o.includes("400 sq ft") && o.includes("77 ft")));
  assert.ok(!draft.assumptions.join(" ").includes("typical 240"));
  const sheet = conciergeSheetSnapshot();
  const priced = priceScope(draft.scope, sheet.items, sheet);
  const shown = priceDesign(d);
  assert.deepEqual([priced.low, priced.high], [shown.low, shown.high]);
  // The default design still says "typical 240 sq ft bed".
  assert.ok(conciergeDraft(DEFAULT_DESIGN).assumptions.join(" ").includes("typical 240 sq ft"));
});

test("server-side parseDesign clamps hostile sizes", () => {
  const d = parseDesign({ area: 1e9, edge: -5 })!;
  assert.deepEqual([d.area, d.edge], [2000, 10]);
  assert.deepEqual([parseDesign({ area: "big" })!.area], [240]);
});

test("a reply must never claim a size that wasn't priced", () => {
  const d = ask("400 sq ft");
  assert.equal(claimsUnpricedSize("Sure, I'll use 400 sq ft and 77 ft of edging.", d), false);
  assert.equal(claimsUnpricedSize("Sure, I'll use 500 sq ft.", d), true);
  assert.equal(claimsUnpricedSize("Done, 400 sq ft it is.", DEFAULT_DESIGN), true);
  assert.equal(claimsUnpricedSize("Switched to black mulch.", d), false);
});

test("the concierge's category is the site's bed/mulch service, if it has one", async () => {
  const { conciergeService } = await import("../lib/concierge/design");
  assert.equal(conciergeService(["Lawn care", "Flower beds and mulch", "Patios"]), "Flower beds and mulch");
  assert.equal(conciergeService(["Garden design"]), "Garden design");
  assert.equal(conciergeService(["Roofing", "Gutters"]), undefined);
});

test("black mulch + cobble asked for at 400 sq ft is still $3,300 to $4,300", () => {
  const p = priceDesign(ask("400 sq ft", { ...DEFAULT_DESIGN, mulch: "black", stones: 3 }));
  assert.deepEqual([p.low, p.high], [3300, 4300]);
});

// Every path to a size must land on the same quantities and price.
test("every sizing path gives the same 400 sq ft quantities and price", () => {
  const bc = { ...DEFAULT_DESIGN, mulch: "black" as const, stones: 3 as const };
  const viaChat = ask("400 sq ft", bc);
  const viaBox = applyPatch(bc, sizePatch({ area: 400, edge: undefined, notes: [] }));      // "Price my bed", edging left blank
  const viaDims = applyPatch(bc, sizePatch(parseSize("make it 400 sq ft")));
  const viaServer = parseDesign(JSON.parse(JSON.stringify(viaChat)))!;
  for (const d of [viaChat, viaBox, viaDims, viaServer]) {
    assert.deepEqual([d.area, d.edge], [400, 77]);
    const p = priceDesign(d);
    assert.deepEqual([p.low, p.high, p.lines.length], [3300, 4300, 7]);
  }
});

test("the concierge resize at 400 sq ft on the default materials is $3,100 to $4,000, and the default stays put", () => {
  // The $3,300 to $4,300 figure is for black mulch + cobble; hardwood + river rock costs less at the same size.
  const p = priceDesign(ask("400 sq ft"));
  assert.deepEqual([p.low, p.high, Math.round(p.materials), Math.round(p.labor), p.laborHours], [3100, 4000, 1850, 1624, 26.19]);
  const def = priceDesign(DEFAULT_DESIGN);
  assert.deepEqual([def.low, def.high], [2150, 2800]);
  const bc = priceDesign({ ...DEFAULT_DESIGN, mulch: "black", stones: 3 });
  assert.deepEqual([bc.low, bc.high], [2250, 2950]);
});

test("naming the stones in chat sets them, so 'black mulch with a cobble border, 400 sq ft' is $3,300 to $4,300", () => {
  const d = ask("black dyed mulch with a cobble border, 400 sq ft");
  assert.deepEqual([d.mulch, d.stones, d.area, d.edge], ["black", 3, 400, 77]);
  const p = priceDesign(d);
  assert.deepEqual([p.low, p.high], [3300, 4300]);
  assert.equal(ask("river rock please").stones, 2);
  assert.equal(ask("scale up the stones").stones, 3);
});
