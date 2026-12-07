import { test } from "node:test";
import assert from "node:assert/strict";
import { ContactSchema, contactErrors } from "../lib/contact";

const good = { name: "Pat Rivera", phone: "(254) 555-0188", email: "pat@example.org", address: "12 Elm St, Granbury, TX" };

test("real contact details pass and are trimmed", () => {
  const r = ContactSchema.safeParse({ ...good, name: "  Pat Rivera " });
  assert.ok(r.success);
  assert.equal(r.data.name, "Pat Rivera");
  assert.equal(contactErrors(good), null);
});

test("each field is validated and nothing is defaulted", () => {
  assert.ok(contactErrors({ ...good, name: "" })?.name);
  assert.ok(contactErrors({ ...good, phone: "555" })?.phone);
  assert.ok(contactErrors({ ...good, phone: "call me maybe" })?.phone);
  assert.ok(contactErrors({ ...good, email: "not-an-email" })?.email);
  assert.ok(contactErrors({ ...good, address: "x" })?.address);
  assert.equal(Object.keys(contactErrors({}) ?? {}).length, 4);
  assert.ok(!ContactSchema.safeParse({}).success);
});
