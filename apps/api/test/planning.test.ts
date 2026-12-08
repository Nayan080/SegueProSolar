import assert from "node:assert/strict";
import test from "node:test";
import { areaCapacity, assessGeometry, defaultInputs, estimate, fallbackSolar, inferIndianDiscom, knownPlace, matchDealers, residentialSubsidy, taxBenefits } from "@segueprosolar/shared";
import type { Point } from "@segueprosolar/shared";

test("PM Surya Ghar residential slabs and cap", () => {
  for (const [kw, subsidy] of [[1, 30000], [2, 60000], [2.5, 69000], [3, 78000], [5, 78000]]) {
    assert.equal(residentialSubsidy(kw), subsidy);
  }
  assert.equal(estimate({ ...defaultInputs, requestedKw: 3, system: "off-grid" }, fallbackSolar()).central, 0);
});

test("C&I first-year tax shield models depreciation, half-year rules and GST basis", () => {
  assert.equal(taxBenefits(500000, "commercial", .25, .12, false, false).firstYearTaxShield, 50000);
  assert.equal(taxBenefits(500000, "commercial", .25, .12, false, true).firstYearTaxShield, 25000);
  const combined = taxBenefits(560000, "industrial", .25, .12, true, false);
  assert.ok(Math.abs(combined.gstCredit - 60000) < .01);
  assert.ok(Math.abs(combined.firstYearTaxShield - 50000) < .01);
});

const ghaziabad = { lat: 28.6692, lng: 77.4538 };
// WGS84 meridional and prime-vertical scale at the fixture origin.
const ghaziabadRing = (left: number, right: number, bottom: number, top: number): Point[] =>
    [[left, bottom], [right, bottom], [right, top], [left, top]]
      .map(([x, y]) => ({ lat: ghaziabad.lat + y * 0.000009022801156231402, lng: ghaziabad.lng + x * 0.000010230438524635164 }));

test("a 10 m square in Ghaziabad measures 100 m² and 1,076 sq ft", () => {
  const square = ghaziabadRing(0, 10, 0, 10);
  const { usableSqm } = assessGeometry(square, []);
  assert.ok(Math.abs(usableSqm - 100) < .02);
  assert.ok(Math.abs(usableSqm * 10.7639 - 1076.39) < .21);
  assert.ok(Math.abs(assessGeometry(square.toReversed(), []).usableSqm - usableSqm) < .001);
});

test("overlapping obstacles are clipped to the site and only subtracted once", () => {
  const result = assessGeometry(ghaziabadRing(0, 10, 0, 10), [ghaziabadRing(0, 4, 0, 5), ghaziabadRing(2, 6, -2, 5)]);
  assert.ok(Math.abs(result.usableSqm - 70) < .02);
  assert.ok(Math.abs(areaCapacity(result.usableSqm, "rooftop") - 70 / 8.36) < .02);
  assert.ok(areaCapacity(result.usableSqm, "open_land") < areaCapacity(result.usableSqm, "rooftop"));
  assert.equal(estimate({ ...defaultInputs, areaSqm: result.usableSqm, requestedKw: 10, sanctionedKw: 4 }, fallbackSolar()).kw, 4);
});

test("Indian DISCOM suggestions use state, locality, district and PIN", () => {
  assert.equal(inferIndianDiscom({ state: "Uttar Pradesh", district: "Ghaziabad", locality: "Indirapuram", pin: "201014" }), "PVVNL");
  assert.equal(inferIndianDiscom({ state: "Uttar Pradesh", city: "Noida", district: "Gautam Buddh Nagar" }), "PVVNL");
  assert.equal(inferIndianDiscom({ state: "Uttar Pradesh", city: "Greater Noida", district: "Gautam Buddha Nagar" }), "NPCL");
  assert.equal(inferIndianDiscom({ state: "Uttar Pradesh", city: "Lucknow" }), "MVVNL");
  assert.equal(inferIndianDiscom({ state: "Haryana", city: "Gurgaon" }), "DHBVN");
  assert.equal(inferIndianDiscom({ state: "Haryana", district: "Ghaziabad" }), "");
  assert.equal(inferIndianDiscom({ state: "Delhi", city: "New Delhi" }), "");
});

test("dealer directory applies radius, capacity, and deterministic distance sorting", () => {
  const point = knownPlace("201001")!;
  const filters = { point, kw: 3, segment: "residential", discomCode: "PVVNL", radius: 25, central: 78000, state: 0, eligibleOnly: false, sort: "distance" } as const;
  const nearby = matchDealers(filters);
  assert.ok(nearby.length > 2);
  assert.ok(nearby.every((row, i) => row.km <= 25 && row.minKw <= 3 && (!i || row.km >= nearby[i - 1].km)));
  const eligible = matchDealers({ ...filters, eligibleOnly: true });
  assert.ok(eligible.length > 0 && eligible.every((row) => row.conditionalAid === 78000 && row.listedFor.includes("PVVNL")));
  assert.ok(matchDealers({ ...filters, radius: null }).length > nearby.length);
});
