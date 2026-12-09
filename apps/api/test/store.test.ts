import assert from "node:assert/strict";
import test from "node:test";
import store, { alternatives, checkCompatibility, milestonePlan, storeCatalog } from "../src/store.js";

test("Waaree kit groups contain equivalent brands", () => {
  for (const id of ["waaree-3kw-dcr", "waaree-5kw-hybrid"]) {
    const rows = alternatives(id);
    assert.ok(rows.some(row => row.brand === "Waaree"));
    assert.ok(new Set(rows.map(row => row.brand)).size >= 4);
  }
});

test("residential direct purchase and single phase loads over 5 kW warn", () => {
  const product = { ...storeCatalog.find(row => row.id === "waaree-3kw-dcr")!, isDcr: false };
  const result = checkCompatibility({
    checkoutMode: "direct_buy", items: [{ id: product.id, quantity: 1 }],
    site: { segment: "residential", recommendedKw: 6, systemType: "on_grid", discomCode: "BRPL", lat: 28.6, lng: 77.2 },
  }, [{ product, quantity: 1 }]);
  assert.equal(result.passes, false);
  assert.match(result.warnings.join(" "), /DCR.*three-phase/);
});

test("both checkout schedules reconcile exactly", () => {
  const steps = milestonePlan("subsidized_turnkey", 135999);
  assert.deepEqual(steps.map(step => step.percentage), [30, 50, 20]);
  assert.equal(steps.reduce((sum, step) => sum + step.amountInr, 0), 135999);
  assert.equal(milestonePlan("direct_buy", 4999)[0]?.amountInr, 4999);
});

test("order API prices from the catalog and computes commission", async () => {
  const databaseUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  try {
    const response = await store.request("/orders", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ checkoutMode: "direct_buy", items: [{ id: "waaree-3kw-dcr", quantity: 2 }],
        consent: true, customerName: "Test Buyer", customerPhone: "9999999999", gross: 1 }),
    });
    assert.equal(response.status, 201);
    const result = await response.json();
    assert.equal(result.gross, 271998);
    assert.doesNotMatch(JSON.stringify(result), /"[^"]*(?:commission|payout)[^"]*"\s*:/i);
    assert.equal(result.status, "preview");
    assert.equal(result.milestones[0].percentage, 100);
  } finally {
    if (databaseUrl !== undefined) process.env.DATABASE_URL = databaseUrl;
  }
});

test("turnkey quote calculates conditional central and UP capital incentives and hides commission", async () => {
  const response = await store.request("/compatibility-check", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ checkoutMode: "subsidized_turnkey", items: [
      { id: "waaree-3kw-dcr", quantity: 1 }, { id: "inverter-5-1", quantity: 1 },
    ], site: { lat: 28.6, lng: 77.4, discomCode: "PVVNL", segment: "residential",
      systemType: "on_grid", recommendedKw: 3, isDcr: true, confirmStateTopUp: true } }),
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.central, 78000);
  assert.equal(result.state, 30000);
  assert.equal(result.net, result.gross - 108000);
  assert.match(result.compatibility.warnings.join(" "), /Duplicate inverters.*different capacity/);
  assert.deepEqual(result.milestones.map((step: { percentage: number }) => step.percentage), [30, 50, 20]);
  assert.doesNotMatch(JSON.stringify(result), /"[^"]*(?:commission|payout)[^"]*"\s*:/i);
});
