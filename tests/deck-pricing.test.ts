import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { priceScope } from "../lib/pricing/pricing";

test("slide 5 uses the same range rounding as the app at both pricing tiers", () => {
  const deck = readFileSync(new URL("../public/deck.html", import.meta.url), "utf8");
  const script = deck.match(/  \/\/ Illustrative inputs\.[\s\S]*?(?=  \/\/ after a mouse or touch drag)/)?.[0];
  assert.ok(script, "the interactive pricing lab is present");

  const items = [
    { sku: "MULCH", name: "Hardwood mulch", qty: 4, unit: "cu yd", unitCost: 42, laborMin: 20 },
    { sku: "HEDGE", name: "Hedge shrubs", qty: 14, unit: "ea", unitCost: 36, laborMin: 25 },
    { sku: "EDGE", name: "Limestone edging", qty: 60, unit: "ft", unitCost: 11, laborMin: 6 },
  ];
  const sheet = items.map(item => ({ ...item, category: "Sample" }));
  const format = (n: number) => "$" + n.toLocaleString("en-US");

  for (const [laborRate, markupPct] of [[40, 0], [70, 25], [120, 60]]) {
    const element = () => ({
      value: "", textContent: "", innerHTML: "", offsetWidth: 0,
      classList: { add() {}, remove() {} }, addEventListener() {},
    });
    const elements = new Map(["rate", "mark", "rows", "rangeOut", "rateOut", "markOut"].map(id => [id, element()]));
    elements.get("rate")!.value = String(laborRate);
    elements.get("mark")!.value = String(markupPct);

    runInNewContext(script, {
      money: format,
      document: { getElementById: (id: string) => elements.get(id) },
    });
    const { low, high } = priceScope(items, sheet, { laborRate, markupPct, supplier: "Sample" });
    assert.equal(elements.get("rangeOut")!.textContent, `${format(low)} – ${format(high)}`);
  }
});

test("deck shortcuts leave controls alone and the comparison supports keys", async () => {
  const { runInNewContext } = await import("node:vm");
  const html = (await import("node:fs")).readFileSync("public/deck.html", "utf8");
  assert.match(html, /id="ba" role="slider" tabindex="0"/);
  let value = 62;
  let onKey: (e: object) => void = () => assert.fail();
  const listen = (_: string, fn: typeof onKey) => { onKey = fn; };
  const element = { style: {} };
  runInNewContext(html.slice(html.indexOf("  function setBA"), html.indexOf("  ba.addEventListener('pointerdown'")), {
    ba: { addEventListener: listen, getAttribute: () => value, setAttribute: (_: string, v: number) => { value = v; } },
    baLine: element, baBefore: element, tagL: element, cancelAnimationFrame() {}, baRaf: null,
  });
  for (const [key, expected] of [["ArrowRight", 63], ["Home", 2], ["End", 98]]) {
    onKey({ key, preventDefault() {} });
    assert.equal(value, expected);
  }
  const start = html.lastIndexOf("  addEventListener('keydown'");
  runInNewContext(html.slice(start, html.indexOf("  var hud", start)), { addEventListener: listen });
  for (const tag of ["button", "a", "select", "input", "textarea", "[contenteditable]"]) {
    onKey({ key: " ", target: { closest: (s: string) => s.split(",").includes(tag) } });
  }
});
