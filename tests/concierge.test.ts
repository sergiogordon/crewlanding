// Designer concierge engine: interpretation, patching and pricing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyPatch, cleanPatch, DEFAULT_DESIGN, designBrief, interpret, priceDesign, describeChange } from "../lib/concierge/design";

const ask = (text: string, from = DEFAULT_DESIGN) => applyPatch(from, interpret(text, from).patch);

test("black mulch changes the mulch and the quote", () => {
  const next = ask("Can we do black mulch?");
  assert.equal(next.mulch, "black");
  assert.ok(priceDesign(next).subtotal > priceDesign(DEFAULT_DESIGN).subtotal);
});

test("roses instead of hedges swaps the planting; hedges instead of roses swaps it back", () => {
  const roses = ask("I'd love roses instead of hedges");
  assert.equal(roses.planting, "roses");
  assert.equal(ask("actually hedges instead of roses", roses).planting, "hedge");
  assert.equal(ask("swap the hedges for roses").planting, "roses");
});

test("more color adds perennials and raises the price, up to a ceiling", () => {
  let d = DEFAULT_DESIGN;
  for (let i = 0; i < 6; i++) d = ask("more color", d);
  assert.equal(d.color, 3);
  assert.ok(priceDesign(d).lines.some((l) => l.sku === "BLOOM-1G" && l.qty === 40));
  assert.ok(priceDesign(d).subtotal > priceDesign(DEFAULT_DESIGN).subtotal);
});

test("scale up the stones steps up one size and stops at boulders", () => {
  let d = ask("scale up the stones");
  assert.equal(d.stones, 3);
  d = ask("bigger stones please", d);
  d = ask("bigger stones please", d);
  assert.equal(d.stones, 4);
  assert.ok(priceDesign(d).lines.some((l) => l.sku === "STONE-BOULDER"));
});

test("modern and artist styles add their own line items", () => {
  assert.ok(priceDesign(ask("make it modern")).lines.some((l) => l.sku === "EDGE-STEEL"));
  assert.ok(priceDesign(ask("something artistic")).lines.some((l) => l.sku === "ART-ACCENT"));
});

test("a request with several asks applies all of them", () => {
  const d = ask("black mulch, roses instead of hedges, a modern look and bigger stones");
  assert.deepEqual([d.mulch, d.planting, d.style, d.stones], ["black", "roses", "modern", 3]);
});

test("unrelated text changes nothing and says so", () => {
  const r = interpret("what's the weather like?", DEFAULT_DESIGN);
  assert.equal(r.understood, false);
  assert.deepEqual(r.patch, {});
});

test("model output is cleaned: unknown fields and out-of-range values are dropped or clamped", () => {
  assert.deepEqual(cleanPatch({ mulch: "gold", color: 99, stones: -4, price: 1, style: "modern" }), { color: 3, stones: 1, style: "modern" });
  assert.deepEqual(cleanPatch(null), {});
  assert.deepEqual(cleanPatch({ color: Number.NaN }), {});
});

test("the quote comes from the pricing engine and never goes negative or zero", () => {
  const p = priceDesign(DEFAULT_DESIGN);
  assert.ok(p.low > 0 && p.high > p.low);
  assert.deepEqual(p.dropped, []);
});

test("reset returns to the starting design", () => {
  assert.deepEqual(ask("start over", ask("black mulch and modern")), DEFAULT_DESIGN);
});

test("the brief fits the quote note and carries the range", () => {
  const d = ask("black mulch, roses instead of hedges, modern, more color, bigger stones");
  const brief = designBrief(d);
  assert.ok(brief.length < 400);
  assert.match(brief, /\$[\d,]+ to \$[\d,]+/);
  assert.match(describeChange(DEFAULT_DESIGN, d), /black mulch/);
});
