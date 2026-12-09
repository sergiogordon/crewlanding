import { test } from "node:test";
import assert from "node:assert/strict";
import type { EveMessage } from "eve/react";
import { eveQuoteEdits, saveEveQuoteEdits } from "../lib/concierge/eve-quote-edits";

const events = (...parts: object[]) => [{ id: "fixture", role: "assistant", parts }] as unknown as EveMessage[];
const render = (callId: string, designKey: string, photoId = "m_yard") => ({
  type: "tool", state: "completed", name: "render_concept", callId, output: { status: "ready", designKey, photoId },
});
const quote = (callId: string, designKey: string, photoIds = ["m_yard"]) => ({
  type: "tool", state: "completed", name: "submit_quote", callId,
  output: { ok: true, designKey, photoIds, estimateUrl: "/e/" + callId },
});
const edits = [{ editToken: "saved-edit" }];

test("repricing the same photo without rerendering cannot put the old edits on the new quote", () => {
  const plans = eveQuoteEdits(events(render("old-render", "A"), quote("old", "A"), quote("new", "B")), { "old-render": edits });
  assert.deepEqual(plans.get("old"), { estimateToken: "old", editTokens: ["saved-edit"] });
  assert.equal(plans.has("new"), false);
});

test("an approved quote can retain edits only from a matching render on one of its selected photos", () => {
  const parts = [render("second-photo", "A", "m_second"), render("first-photo", "A"), quote("accepted", "A", ["m_second"])];
  const plans = eveQuoteEdits(events(...parts, { ...quote("declined", "A"), state: "rejected" }), { "second-photo": edits, "first-photo": [{ editToken: "wrong-photo" }] });
  assert.deepEqual(plans.get("accepted"), { estimateToken: "accepted", editTokens: ["saved-edit"] });
  assert.equal(plans.has("declined"), false);
});

test("the browser retries a transient image save and recognizes an idempotent success", async () => {
  let calls = 0;
  const delays: number[] = [];
  const status = await saveEveQuoteEdits({
    plan: { estimateToken: "abc", editTokens: ["a", "b"] },
    signal: new AbortController().signal,
    post: async () => ++calls === 1 ? new Response(null, { status: 503 }) : Response.json({ attached: 0, saved: 2 }),
    backoff: async (n) => { delays.push(n); },
  });
  assert.equal(status, "saved");
  assert.deepEqual(delays, [0]);
});

test("partial saves, permanent errors, and exhausted retries report failure instead of success", async () => {
  const delays: number[] = [];
  const args = {
    plan: { estimateToken: "abc", editTokens: ["a", "b"] },
    signal: new AbortController().signal,
    backoff: async (n: number) => { delays.push(n); },
  };
  assert.equal(await saveEveQuoteEdits({ ...args, post: async () => Response.json({ attached: 1, saved: 1 }) }), "partial");
  assert.equal(await saveEveQuoteEdits({ ...args, post: async () => new Response(null, { status: 403 }) }), "failed");
  assert.deepEqual(delays, []);
  assert.equal(await saveEveQuoteEdits({ ...args, post: async () => { throw new Error("offline"); } }), "failed");
  assert.deepEqual(delays, [0, 1, 2]);
});
