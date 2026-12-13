import assert from "node:assert/strict";
import { test } from "node:test";
import { originalPhotoForConcept } from "../lib/rendering/concept-comparison";
import type { ConceptVersion } from "../lib/rendering/concepts";
import type { MediaItem } from "../lib/estimate/types";

const media = (kind: MediaItem["kind"], id: string, index: number): MediaItem => ({ kind, id, index, url: "/" + id, label: null });
const item = (id: string, kind: ConceptVersion["kind"], sourceId: string | null = null): ConceptVersion =>
  ({ id, kind, sourceId, createdAt: "", status: "ready", instructions: null, url: "/" + id, reason: null });
const photoA = media("photo", "front", 0);
const photoB = media("photo", "side", 1);
const view = { photos: [photoA, photoB], renders: [media("render", "side-concept", 1)] };

test("a revision of a revision compares to its matching photo, not the first photo", () => {
  const original = item("side-concept", "initial");
  const edit = item("edit-1", "edit", original.id);
  const latest = item("edit-2", "edit", edit.id);
  assert.equal(originalPhotoForConcept(latest, [latest, original, edit], view), photoB);
});

test("a missing or circular source does not show an unrelated original photo", () => {
  const a = item("a", "edit", "b");
  const b = item("b", "edit", "a");
  assert.equal(originalPhotoForConcept(a, [a], view), undefined);
  assert.equal(originalPhotoForConcept(a, [a, b], view), undefined);
  assert.equal(originalPhotoForConcept(item("missing-render", "initial"), [], view), undefined);
});

test("a legacy design that used the first photo keeps that baseline through later edits", () => {
  const original = item("legacy", "earlier");
  const edit = item("edit", "edit", original.id);
  assert.equal(originalPhotoForConcept(edit, [original, edit], view), photoA);
});

test("edits made in chat with Eve compare to the first photo", () => {
  const first = item("edit_eve_1", "edit", "eve");
  const second = item("edit_eve_2", "edit", first.id);
  assert.equal(originalPhotoForConcept(second, [first, second], view), photoA);
});

test("edits made in chat with Eve compare to the photo Eve drew on", () => {
  const edit = item("edit_eve_3", "edit", "eve:side");
  assert.equal(originalPhotoForConcept(edit, [edit], view), photoB);
});
