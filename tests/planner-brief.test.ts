import { test } from "node:test";
import assert from "node:assert/strict";
import { plannerBrief, plannerFoundation, plannerQuestion, PLANNER_BRIEF_MAX } from "../lib/planner-brief";

test("the quote keeps the homeowner's exact language and the order of their corrections", () => {
  const before = "Double-tier white stone along the front bed.";
  const correction = "Front only; keep the oak. Use pale limestone, not bright white.";
  const brief = plannerBrief([before, correction], "Two low tiers in pale limestone along the front bed.");
  assert.ok(brief.includes(before));
  assert.ok(brief.endsWith(correction));
  assert.ok(brief.indexOf(before) < brief.indexOf(correction));
  assert.equal(plannerBrief([], "Invented suggestion"), "");
});

test("when the estimate field fills up, reserve room for the newest homeowner choices", () => {
  const latest = "Preserve the two Japanese maples and switch to black mulch.";
  const brief = plannerBrief(Array(5).fill("a".repeat(300)).concat(latest), "A suggested summary");
  assert.ok(brief.length <= PLANNER_BRIEF_MAX);
  assert.ok(brief.endsWith(latest));
  assert.ok(!brief.endsWith("A suggested summary"));
});

test("if Eve is offline, tiered stone gets a specific question without a pricing promise", () => {
  assert.match(plannerQuestion(["I want a double-decker white stone border"]), /whole garden or just one side/);
  assert.match(plannerQuestion([]), /black mulch.*natural brown mulch/);
});

test("guidance moves from mulch to plants and skips both when free text already answers them", () => {
  assert.match(plannerFoundation(["Use black mulch."])?.question ?? "", /seasonal flowers.*native plants/);
  assert.equal(plannerFoundation(["Keep the existing mulch, please use colorful low-water natives."]), null);
  assert.match(plannerFoundation(["Please recommend a mulch that fits the yard."])?.question ?? "", /plants/);
});
