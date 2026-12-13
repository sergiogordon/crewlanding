import { test } from "node:test";
import assert from "node:assert/strict";
import { appendQuoteNote, nextQuoteNoteSuggestion } from "../lib/quotes/note-suggestions";

test("landscaping note starts with copy tailored to the chosen service and offers related follow-ups", () => {
  const services = ["Tree and shrub trimming", "Flower beds and mulch"];
  const first = nextQuoteNoteSuggestion("", services, 800);
  assert.match(first ?? "", /fresh mulch/);
  const next = nextQuoteNoteSuggestion(appendQuoteNote("", first!), services, 800);
  assert.match(next ?? "", /low-water plants/);
  const afterTwo = appendQuoteNote(appendQuoteNote("", first!), next!);
  const third = nextQuoteNoteSuggestion(afterTwo, services, 800);
  assert.match(third ?? "", /plants can be kept/);
  assert.match(nextQuoteNoteSuggestion(appendQuoteNote(afterTwo, third!), services, 800) ?? "", /trees and shrubs/);
});

test("the visitor’s own note outranks selected services and isn't repeated", () => {
  const note = "The sprinklers aren’t reaching the far edge";
  const suggestion = nextQuoteNoteSuggestion(note, ["Weekly mowing"], 800);
  assert.match(suggestion ?? "", /sprinkler coverage/);
  const updated = appendQuoteNote(note, suggestion!);
  assert.ok(updated.startsWith(note + "\n"));
  assert.match(nextQuoteNoteSuggestion(updated, ["Weekly mowing"], 800) ?? "", /drip irrigation/);
});

test("a full note does not offer suggestions, and append preserves existing formatting", () => {
  assert.equal(nextQuoteNoteSuggestion("A".repeat(799), ["Weekly mowing"], 800), null);
  assert.equal(appendQuoteNote("First line\n", "Next line"), "First line\nNext line");
  assert.equal(appendQuoteNote("", "Next line"), "Next line");
  assert.match(nextQuoteNoteSuggestion("", [], 800) ?? "", /compare/);
});
