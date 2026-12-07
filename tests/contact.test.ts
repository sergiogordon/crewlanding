import { test } from "node:test";
import assert from "node:assert/strict";
import { ContactSchema, contactErrors, estimateEmailRecipient, quoteContactSchema } from "../lib/contact";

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

test("demo reviewers can submit no contact details or use short, informal placeholders", () => {
  const schema = quoteContactSchema("t_demo_brazos");
  assert.deepEqual(schema.parse({}), { name: "", phone: "", email: "", address: "" });
  assert.deepEqual(schema.parse({ name: " S ", phone: "123", email: "demo", address: "NA" }), {
    name: "S", phone: "123", email: "demo", address: "NA",
  });
  assert.ok(quoteContactSchema("t_demo_cedar").safeParse({ address: "NA" }).success);
  assert.ok(!schema.safeParse({ address: "a".repeat(161) }).success);
});

test("real tenants retain required validation, and demo emails never go out", () => {
  assert.ok(!quoteContactSchema("t_demo_brazos-other").safeParse({}).success);
  assert.ok(!quoteContactSchema("t_customer").safeParse({ ...good, address: "NA" }).success);
  assert.ok(quoteContactSchema("t_customer").safeParse(good).success);
  assert.equal(estimateEmailRecipient("t_demo_brazos", good.email), null);
  assert.equal(estimateEmailRecipient("t_demo_cedar", good.email), null);
  assert.equal(estimateEmailRecipient("t_customer", good.email), good.email);
});
