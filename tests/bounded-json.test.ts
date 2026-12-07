import { test } from "node:test";
import assert from "node:assert/strict";
import { readBoundedJson } from "../lib/bounded-json";

test("parses a normal revision with multibyte text split across chunks", async () => {
  const bytes = new TextEncoder().encode(JSON.stringify({ instructions: "Add a café-colored border" }));
  const body = new ReadableStream({
    start(c) {
      for (const byte of bytes) c.enqueue(Uint8Array.of(byte));
      c.close();
    },
  });
  const req = new Request("https://example.test", { method: "POST", body, duplex: "half" } as RequestInit);
  assert.deepEqual(await readBoundedJson(req, bytes.length), { status: "ok", value: { instructions: "Add a café-colored border" } });
});

test("stops reading when a stream exceeds its byte budget", async () => {
  let cancelled = false;
  const body = new ReadableStream({
    start(c) { c.enqueue(new TextEncoder().encode('{"note":"garden"}')); },
    cancel() { cancelled = true; },
  });
  const req = new Request("https://example.test", { method: "POST", body, duplex: "half" } as RequestInit);
  assert.deepEqual(await readBoundedJson(req, 12), { status: "too_large" });
  assert.equal(cancelled, true);
});
