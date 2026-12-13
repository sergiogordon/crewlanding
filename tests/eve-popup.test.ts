import { test } from "node:test";
import assert from "node:assert/strict";
import { popupTenant, requirePopupTenant } from "../agent/lib/popup";
import { EVE_POPUP_SURFACE } from "../lib/concierge/token";
import { eveVisitorId } from "../lib/concierge/popup-visitor";
import { signEveActionToken, verifyEveActionToken } from "../lib/eve-actions";
import { signEveConcept, verifyEveConcept } from "../lib/rendering/eve-concept";

const auth = (attributes: Record<string, string>) => ({ attributes });
const visitor = eveVisitorId("d9213123-0927-46e6-9940-a55cec28db74")!;
const popup = { surface: EVE_POPUP_SURFACE, tenant: "t_demo_brazos", visitor };

test("only a popup token for an allowed business unlocks the action tools", () => {
  assert.equal(popupTenant(auth(popup)), "t_demo_brazos");
  // The inline planner's token carries no claims.
  assert.equal(popupTenant(auth({})), null);
  assert.equal(popupTenant(null), null);
  assert.equal(popupTenant(undefined), null);
  // A tenant the popup isn't enabled for, or the wrong surface, gets nothing.
  assert.equal(popupTenant(auth({ ...popup, tenant: "t_other" })), null);
  assert.equal(popupTenant(auth({ ...popup, surface: "planner" })), null);
  assert.equal(popupTenant(auth({ ...popup, visitor: "" })), null);
});

test("tools refuse to run outside the popup", () => {
  assert.throws(() => requirePopupTenant(auth({})), /only available in the Eve popup/);
  assert.equal(requirePopupTenant(auth(popup)), "t_demo_brazos");
});

test("callback tokens carry the signed browser identity used to scope uploaded photos", async () => {
  const secret = "eve-action-token-test-secret";
  const claims = { session: "eve-session", tenant: popup.tenant, visitor };
  const token = await signEveActionToken(claims, secret);
  assert.deepEqual(await verifyEveActionToken(token, secret), claims);
  assert.equal(await verifyEveActionToken(token, "different-secret"), null);
  assert.equal(await verifyEveActionToken(await signEveActionToken({ ...claims, visitor: "" }, secret), secret), null);
});

test("a concept edit token authorizes its source rendering for the same browser", async () => {
  const secret = "eve-concept-edit-test-secret";
  const source = { tenant: popup.tenant, visitor, photoId: "m_photo", mediaId: "rd_render" };
  const token = await signEveConcept(source, secret);
  assert.deepEqual(await verifyEveConcept(token, visitor, secret), source);
  assert.equal(await verifyEveConcept(token, "another-browser", secret), null);
  assert.equal(await verifyEveConcept(token, visitor, "different-secret"), null);
  const callbackToken = await signEveActionToken({ ...source, session: "eve-session" }, secret);
  assert.equal(await verifyEveConcept(callbackToken, visitor, secret), null);
});

test("an Eve quote key changes with the design, photos or note, and stays within one chat", async () => {
  const { eveQuoteKey, eveSessionKeyPrefix } = await import("../lib/eve-actions");
  const { parseIdempotencyKey } = await import("../lib/quotes/idempotency");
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

test("download links ask the media route or Blob for an attachment without breaking on relative paths", async () => {
  const { eveDownloadUrl } = await import("../components/eve/eve-concept-card");
  assert.equal(eveDownloadUrl("/api/media/m_photo"), "/api/media/m_photo?download=1");
  assert.equal(eveDownloadUrl("/samples/yard.jpg?v=2"), "/samples/yard.jpg?v=2&download=1");
  assert.equal(eveDownloadUrl("https://store.public.blob.vercel-storage.com/p.jpg"), "https://store.public.blob.vercel-storage.com/p.jpg?download=1");
});
