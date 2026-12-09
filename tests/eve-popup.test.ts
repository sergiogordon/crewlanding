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
