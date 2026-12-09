import assert from "node:assert/strict";
import test from "node:test";
import { indianMobilePattern, indianPinPattern, invalidPinQuery, money } from "@segueprosolar/shared";
import app from "../src/app.js";
import { db } from "../src/db/client.js";
import { qualifiedLeads } from "../src/db/schema.js";

test("health reports the deployment region and an ISO timestamp", async () => {
  const response = await app.request("/api/health");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const health = await response.json();
  assert.equal(health.status, "ok");
  assert.equal(health.region, "delhi-first");
  assert.equal(new Date(health.timestamp).toISOString(), health.timestamp);
});

test("India input rules preserve address searches and reject malformed PINs and phones", async () => {
  assert.ok(indianPinPattern.test("110001"));
  assert.equal(invalidPinQuery("New Delhi 110001"), false);
  assert.equal(invalidPinQuery("011001"), true);
  assert.ok(indianMobilePattern.test("+91 9876543210"));
  assert.equal(indianMobilePattern.test("+44 9876543210"), false);
  assert.equal(money(180000), "₹1,80,000");
  assert.equal((await app.request("/api/gis/geocode?q=011001")).status, 400);
  const badContact = await app.request("/api/leads/contact", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Test Buyer", phone: "1234567890", message: "Question about the planner", consent: true }),
  });
  assert.equal(badContact.status, 400);
  const body = await badContact.json();
  assert.match(body.error, /valid Indian mobile/);
});

test("contact enquiries are stored with consent and receive a public reference", async t => {
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgresql://unused";
  const insert = t.mock.method(db, "insert", (table: unknown) => {
    assert.equal(table, qualifiedLeads);
    return { values: (row: { kind: string; context: { message: string }; contact: { phone: string } }) => {
      assert.equal(row.kind, "contact");
      assert.equal(row.context.message, "Please help with my roof estimate");
      assert.equal(row.contact.phone, "9876543210");
      return { returning: async () => [{ id: "contact-reference" }] };
    } };
  });
  const contact = { name: "Test Buyer", phone: "9876543210", message: "Please help with my roof estimate" };
  const send = (consent: boolean) => app.request("/api/leads/contact", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...contact, consent }),
  });
  try {
    assert.equal((await send(false)).status, 400);
    const response = await send(true);
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), { id: "contact-reference" });
    assert.equal(insert.mock.callCount(), 1);
  } finally {
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
  }
});
