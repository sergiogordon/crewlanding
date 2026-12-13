import { test } from "node:test";
import assert from "node:assert/strict";
import { formatQuoteServices, orderedQuoteServices, splitQuoteServices, toggleQuoteService } from "../lib/quotes/services";
import { readAndScope } from "../lib/estimate/ai";
import { tradeProfile } from "../lib/trades";

const mowing = "Weekly mowing";
const beds = "Flower beds and mulch";
const trim = "Tree and shrub trimming";

test("adding a second landscaping service does not replace the first", () => {
  const chosen = toggleQuoteService(toggleQuoteService([], beds, true), trim, true);
  assert.deepEqual(chosen, [beds, trim]);
  assert.deepEqual(toggleQuoteService(chosen, beds, true), [trim]);
});

test("Help me choose is exclusive and other trades keep single selection", () => {
  assert.deepEqual(toggleQuoteService([beds, trim], "", true), [""]);
  assert.deepEqual(toggleQuoteService([""], "", true), []);
  assert.deepEqual(toggleQuoteService([""], trim, true), [trim]);
  assert.deepEqual(toggleQuoteService([beds], trim, false), [trim]);
});

test("the submitted quote retains all offered selections, independent of click order, but never stores unknown labels", () => {
  const ordered = orderedQuoteServices([trim, "unknown", trim, beds], [mowing, beds, trim]);
  assert.deepEqual(ordered, [beds, trim]);
  assert.deepEqual(splitQuoteServices(formatQuoteServices(ordered)), [beds, trim]);
});

test("fallback scopes both selected services and discloses items not priced", async (t) => {
  const previous = process.env.AI_FORCE_FALLBACK;
  process.env.AI_FORCE_FALLBACK = "1";
  t.after(() => {
    if (previous === undefined) delete process.env.AI_FORCE_FALLBACK;
    else process.env.AI_FORCE_FALLBACK = previous;
  });
  const result = await readAndScope({
    photos: [], service: formatQuoteServices([mowing, trim, "Fence painting"]), message: null,
    business: "Brazos Valley", profile: tradeProfile("landscaping"), ctx: { orgId: "test", tenantId: "test" },
    sheet: ["MOW-VISIT", "TRIM-HR", "HAUL"].map((sku) => ({ sku, name: sku, category: "test", unit: "visit", unitCost: 0, laborMin: 0 })),
  });
  assert.equal(result.source, "template");
  assert.deepEqual(result.draft.scope.map((line) => line.sku), ["MOW-VISIT", "TRIM-HR", "HAUL"]);
  assert.match(result.draft.assumptions.join(" "), /Not priced here.*Fence painting/);
});
