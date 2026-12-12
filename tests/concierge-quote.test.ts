// Quote hand-off: the estimate a customer gets must reconcile with what the concierge showed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyPatch, conciergeDraft, conciergeSheetSnapshot, DEFAULT_DESIGN, designBrief, interpret, parseDesign, priceDesign, type Design } from "../lib/concierge/design";
import { priceScope } from "../lib/estimate/pricing";

const ask = (text: string, from: Design = DEFAULT_DESIGN) => applyPatch(from, interpret(text, from).patch);

/** What the quote workflow does: price the stored draft against the stored sheet snapshot, after a JSON round trip. */
function estimateFor(stored: unknown) {
  const design = parseDesign(JSON.parse(JSON.stringify(stored)))!;
  const draft = conciergeDraft(design);
  const sheet = JSON.parse(JSON.stringify(conciergeSheetSnapshot()));
  return { draft, pricing: priceScope(draft.scope, sheet.items, sheet) };
}

test("estimate matches the concierge range and line items (cobble, black mulch, roses, modern)", () => {
  let d = ask("black mulch, roses instead of hedges, more color");
  d = ask("scale up stone, more modern", d);
  assert.equal(d.stones, 3);
  const shown = priceDesign(d);
  const { pricing } = estimateFor(d);
  assert.equal(pricing.low, shown.low);
  assert.equal(pricing.high, shown.high);
  assert.deepEqual(pricing.lines.map((l) => [l.sku, l.qty, l.total]), shown.lines.map((l) => [l.sku, l.qty, l.total]));
  const names = pricing.lines.map((l) => l.name).join("|");
  assert.match(names, /Cobble/);
  assert.match(names, /Black dyed mulch/);
  assert.match(names, /Shrub rose/);
  assert.doesNotMatch(names, /River rock|Hardwood mulch/);
});

test("every combination of design choices reconciles", () => {
  for (const mulch of ["hardwood", "cedar", "black"] as const)
    for (const planting of ["hedge", "roses"] as const)
      for (const style of ["classic", "modern", "artist"] as const)
        for (const stones of [1, 2, 3, 4] as const)
          for (const color of [0, 1, 2, 3] as const) {
            const shown = priceDesign({ mulch, planting, style, stones, color });
            const { pricing } = estimateFor({ mulch, planting, style, stones, color });
            assert.deepEqual([pricing.low, pricing.high, pricing.lines.length], [shown.low, shown.high, shown.lines.length]);
          }
});

test("the brief's range is the estimate's range, and the draft states no price", () => {
  const d = ask("black mulch and roses");
  const p = priceDesign(d);
  const { pricing } = estimateFor(d);
  assert.ok(designBrief(d, p).includes(`$${pricing.low.toLocaleString("en-US")} to $${pricing.high.toLocaleString("en-US")}`));
  assert.ok(!/\$\d/.test(JSON.stringify(conciergeDraft(d))));
});

test("parseDesign cleans untrusted input", () => {
  assert.equal(parseDesign("nope"), null);
  assert.deepEqual(parseDesign({ mulch: "gold", stones: 99, color: -4, style: "modern" }), { ...DEFAULT_DESIGN, stones: 4, color: 0, style: "modern" });
});

test("custom edging replaces the standard edge and tree rings are separate provisional lines", () => {
  const base = { ...DEFAULT_DESIGN, style: "modern" as const, mulch: "black" as const };
  const custom = [
    { kind: "bedBorder" as const, label: "White stone bed border" },
    { kind: "treeBorder" as const, label: "White stone tree rings", quantity: 24 },
    { kind: "labor" as const, label: "Move planter", quantity: 2 },
  ];
  const revised = applyPatch(base, { custom });
  const price = priceDesign(revised);
  assert.equal(price.provisional, true);
  assert.equal(price.lines.some(line => line.sku.startsWith("EDGE-")), false);
  assert.ok(price.lines.some(line => line.sku === "MULCH-BLACK"));
  assert.deepEqual(price.lines.filter(line => line.allowance).map(line => line.qty), [60, 24, 2]);
  const sheet = conciergeSheetSnapshot(revised);
  assert.deepEqual(priceScope(conciergeDraft(revised).scope, sheet.items, sheet), price);
  assert.deepEqual(priceDesign(applyPatch(revised, { custom: [] })), priceDesign(base));
  assert.deepEqual(parseDesign(JSON.parse(JSON.stringify(revised))), revised);
});
