import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_DESIGN } from "../lib/concierge/design";
import { readRenderTicket, signRenderTicket } from "../lib/concierge/render-ticket";

test("a studio render can only be reused for its own photo, business and exact approved design", async () => {
  process.env.AUTH_SECRET = "test-concierge-signature-ephemeral-key-only";
  const input = { tenantId: "t_brazos", photoId: "m_example", mediaId: `rd_${"a".repeat(40)}`, design: DEFAULT_DESIGN };
  const ticket = await signRenderTicket(input);
  assert.equal((await readRenderTicket(ticket, input))?.mediaId, input.mediaId);
  assert.equal(await readRenderTicket(ticket, { ...input, tenantId: "t_other" }), null);
  assert.equal(await readRenderTicket(ticket, { ...input, photoId: "m_other" }), null);
  assert.equal(await readRenderTicket(ticket, { ...input, design: { ...DEFAULT_DESIGN, mulch: "black" } }), null);
  assert.equal(await readRenderTicket(ticket + "invalid", input), null);
});
