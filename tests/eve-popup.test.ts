import { test } from "node:test";
import assert from "node:assert/strict";
import { popupTenant, requirePopupTenant } from "../agent/lib/popup";
import { EVE_POPUP_SURFACE } from "../lib/concierge/token";

const auth = (attributes: Record<string, string>) => ({ attributes });

test("only a popup token for an allowed business unlocks the action tools", () => {
  assert.equal(popupTenant(auth({ surface: EVE_POPUP_SURFACE, tenant: "t_demo_brazos" })), "t_demo_brazos");
  // The inline planner's token carries no claims.
  assert.equal(popupTenant(auth({})), null);
  assert.equal(popupTenant(null), null);
  assert.equal(popupTenant(undefined), null);
  // A tenant the popup isn't enabled for, or the wrong surface, gets nothing.
  assert.equal(popupTenant(auth({ surface: EVE_POPUP_SURFACE, tenant: "t_other" })), null);
  assert.equal(popupTenant(auth({ surface: "planner", tenant: "t_demo_brazos" })), null);
});

test("tools refuse to run outside the popup", () => {
  assert.throws(() => requirePopupTenant(auth({})), /only available in the Eve popup/);
  assert.equal(requirePopupTenant(auth({ surface: EVE_POPUP_SURFACE, tenant: "t_demo_brazos" })), "t_demo_brazos");
});

test("an Eve quote key changes with the design, photos or note, and stays within one chat", async () => {
  const { eveQuoteKey, eveSessionKeyPrefix } = await import("../lib/eve-actions");
  const { parseIdempotencyKey } = await import("../lib/quote-idempotency");
  const base = { design: { mulch: "black" }, photoIds: ["m_a"], note: "Keep the oak" };
  const key = eveQuoteKey("sess_1", base);
  assert.equal(parseIdempotencyKey(key), key);
  assert.ok(key.startsWith(eveSessionKeyPrefix("sess_1")));
  assert.equal(eveQuoteKey("sess_1", { ...base, note: "  keep the  OAK " }), key);
  assert.notEqual(eveQuoteKey("sess_1", { ...base, note: "Keep the oak and the path" }), key);
  assert.notEqual(eveQuoteKey("sess_1", { ...base, design: { mulch: "cedar" } }), key);
  assert.notEqual(eveQuoteKey("sess_1", { ...base, photoIds: [] }), key);
  assert.notEqual(eveQuoteKey("sess_2", base), key);
  assert.ok(!key.startsWith(eveSessionKeyPrefix("sess_2")));
});
