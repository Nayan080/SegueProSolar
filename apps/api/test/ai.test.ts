import assert from "node:assert/strict";
import test from "node:test";
import ai from "../src/ai/routes.js";
import { auditQuote, billSchema, localQuote, vendorTrust } from "../src/ai/analysis.js";
import { parseCompletion } from "../src/ai/groq.js";
import { db } from "../src/db/client.js";

function request(endpoint: string, payload: object) {
  return ai.request(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
}
function completion(content: string) {
  return { choices: [{ message: { content } }] };
}
function environment(t: { after(fn: () => void): void }, key: string, value?: string) {
  const previous = process.env[key];
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
  t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
}

test("malformed Groq JSON and schema mismatches safely fall back to local extraction", async t => {
  assert.equal(parseCompletion(completion("not JSON"), billSchema), null);
  assert.equal(parseCompletion(completion('{"monthlyBillInr":"3000"}'), billSchema), null);
  environment(t, "GROQ_API_KEY", "unit-test-secret-not-for-client");
  t.mock.method(globalThis, "fetch", async () => Response.json(completion('{"monthlyBillInr":"3000"}')));
  const response = await request("/scan-bill", { text: "BRPL. Monthly bill: ₹2,400. Sanctioned load: 5 kW. Residential." });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.mode, "local");
  assert.equal(result.bill.monthlyBillInr, 2400);
  assert.match(result.planner, /discom=BRPL/);
  assert.ok(result.estimate.kw > 0);
});

test("quote flags price, non-DCR, and deactivation even if vendor also has a listing", async t => {
  environment(t, "DATABASE_URL", "postgresql://test-mock");
  t.mock.method(db, "execute", async () => ({ rows: [{ status: "listed" }, { status: "deactivated" }] }));
  const text = "Vendor: Test Installer\n3 kW\nTotal: ₹2,45,500\nNon-DCR modules\nIncludes ACDB";
  const quote = localQuote(text);
  const result = auditQuote(quote, await vendorTrust(quote.vendorName), text, true);
  assert.equal(result.vendor, "deactivated");
  assert.equal(result.benchmark, "Overpriced");
  assert.ok(Math.abs(result.wattPrice! - 81.8333) < .001);
  assert.match(result.flags.join(" "), /Non-DCR.*DCDB.*five-year maintenance/);
  assert.match(result.kit!.href, /^\/store\?product=/);
});

test("a Groq rate limit retries on the fast model and the response only contains government sources", async t => {
  const secret = "unit-test-secret-not-for-client";
  environment(t, "GROQ_API_KEY", secret);
  environment(t, "GROQ_TEXT_MODEL", "primary-test-model");
  environment(t, "GROQ_FAST_MODEL", "fast-test-model");
  const models: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    assert.equal(url, "https://api.groq.com/openai/v1/chat/completions");
    assert.equal(new Headers(options.headers).get("authorization"), `Bearer ${secret}`);
    models.push(JSON.parse(String(options.body)).model);
    return models.length === 1 ? new Response(null, { status: 429 })
      : Response.json(completion(JSON.stringify({ ids: ["dcr", "javascript:alert(1)", secret] })));
  });
  const response = await request("/policy-qa", { question: "Do I need DCR panels for PM Surya Ghar?" });
  assert.deepEqual(models, ["primary-test-model", "fast-test-model"]);
  assert.equal(response.status, 200);
  const raw = await response.text();
  assert.ok(!raw.includes(secret));
  assert.ok(!raw.includes("javascript:"));
  const result = JSON.parse(raw);
  assert.match(result.notice, /fast model/);
  assert.equal(result.readings[0].id, "dcr");
  assert.ok(result.readings.every((row: { url: string }) => new URL(row.url).hostname.endsWith(".gov.in")));
});

test("no-key samples work without Groq and uncertain questions do not fabricate citations", async t => {
  environment(t, "GROQ_API_KEY");
  const outbound = t.mock.method(globalThis, "fetch", async () => { throw new Error("No outbound fetch expected"); });
  const sample = await (await request("/scan-bill", { sample: true })).json();
  assert.equal(sample.bill.discomCode, "BRPL");
  assert.ok(sample.estimate.central > 0);
  assert.equal((await request("/audit-quote", { sample: true })).status, 200);
  const policy = await (await request("/policy-qa", { question: "How do I bake chocolate cookies?" })).json();
  assert.deepEqual(policy.readings, []);
  const advice = await (await request("/advisor", { question: "3 kW Waaree vs Tata Power Solar in Delhi?" })).json();
  assert.equal(advice.model.kw, 3);
  assert.ok(advice.alternatives.some((row: { brand: string }) => row.brand === "Tata Power Solar"));
  assert.equal(outbound.mock.callCount(), 0);
});
