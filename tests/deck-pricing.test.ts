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
