import assert from "node:assert/strict";
import test from "node:test";
import { areaCapacity, assessGeometry, defaultInputs, estimate, fallbackSolar, knownPlace, matchDealers, residentialSubsidy, taxBenefits } from "@segueprosolar/shared";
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

test("overlapping obstacles are clipped to the site and only subtracted once", () => {
  const origin = { lat: 28.6692, lng: 77.4538 };
  const radians = Math.PI / 180;
  const metre = 1 / (6371008.8 * radians);
  const ring = (left: number, right: number, bottom: number, top: number): Point[] =>
    [[left, bottom], [right, bottom], [right, top], [left, top]]
      .map(([x, y]) => ({ lat: origin.lat + y * metre, lng: origin.lng + x * metre / Math.cos(origin.lat * radians) }));
  const result = assessGeometry(ring(0, 10, 0, 10), [ring(0, 4, 0, 5), ring(2, 6, -2, 5)]);
  assert.ok(Math.abs(result.usableSqm - 70) < .02);
  assert.ok(Math.abs(areaCapacity(result.usableSqm, "rooftop") - 70 / 8.36) < .02);
  assert.ok(areaCapacity(result.usableSqm, "open_land") < areaCapacity(result.usableSqm, "rooftop"));
  assert.equal(estimate({ ...defaultInputs, areaSqm: result.usableSqm, requestedKw: 10, sanctionedKw: 4 }, fallbackSolar()).kw, 4);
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
