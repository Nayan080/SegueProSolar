import assert from "node:assert/strict";
import test from "node:test";
import { defaultInputs, detectUtilityLocally, estimate, fallbackSolar, monthlyEmi } from "@segueprosolar/shared";
import { buildingFootprint, selectBuilding } from "../src/gis.js";

test("Delhi and NCR planning polygons resolve to the expected utilities", () => {
  for (const [lat, lng, code] of [
    [28.6315, 77.2167, "NDMC"], [28.5245, 77.2066, "BRPL"], [28.6304, 77.2773, "BYPL"],
    [28.7495, 77.0565, "TPDDL"], [28.6692, 77.4538, "PVVNL"],
  ] as const) assert.equal(detectUtilityLocally({ lat, lng })?.utilityCode, code);
  assert.equal(detectUtilityLocally({ lat: 19.08, lng: 72.88 }), null);
});

test("footprint lookup prefers a containing way and ignores distant or open ways", () => {
  const rectangle = (south: number, west: number) => ({
    geometry: [[south, west], [south, west + .0001], [south + .0001, west + .0001], [south + .0001, west], [south, west]]
      .map(([lat, lng]) => ({ lat, lng })),
  });
  const point = { lat: 28.63005, lng: 77.22005 };
  const actual = rectangle(28.63, 77.22);
  const adjacent = rectangle(28.63, 77.22012);
  const found = selectBuilding(point, [adjacent, actual]);
  assert.ok(found.found && found.polygon.coordinates[0][0][0] === 77.22 && found.areaSqm > 100);
  assert.ok(selectBuilding(point, [adjacent]).found);
  assert.deepEqual(selectBuilding(point, [rectangle(28.635, 77.225)]), { found: false, reason: "unmapped" });
});

test("Delhi and UP incentives and loan payments use the expected inputs", () => {
  const modeled = { ...defaultInputs, requestedKw: 3, confirmStateTopUp: true };
  const solar = fallbackSolar();
  const newDelhi = estimate({ ...modeled, delhi: true }, solar);
  assert.equal(newDelhi.central, 78000);
  assert.equal(newDelhi.state, 78000);
  assert.equal(newDelhi.firstYearGbi, 0);
  const legacy = estimate({ ...modeled, delhi: true, legacyGbi: true }, solar);
  assert.equal(legacy.state, 0);
  assert.equal(legacy.firstYearGbi, 3 * legacy.annualKwh);
  const legacyLarger = estimate({ ...modeled, requestedKw: 5, delhi: true, legacyGbi: true }, solar);
  assert.equal(legacyLarger.firstYearGbi, 2 * legacyLarger.annualKwh);
  const rwa = estimate({ ...modeled, delhi: true, segment: "rwa", households: 10, requestedKw: 50 }, solar);
  assert.equal(rwa.central, 18000 * 30);
  assert.equal(rwa.state, 11000 * 30);
  const up = estimate({ ...modeled, statePerKw: 15000, stateCap: 30000 }, solar);
  assert.equal(up.central + up.state, 108000);
  assert.equal(estimate({ ...modeled, delhi: true, dcr: false }, solar).central, 0);
  assert.equal(monthlyEmi(120000, 0, 1), 10000);
  assert.ok(Math.abs(monthlyEmi(100000, .12, 1) - 8884.8789) < .01);
});

test("roof snap fails over and accepts Overpass lon coordinates", async t => {
  let attempts = 0;
  const geometry = [
    [28.63, 77.22], [28.63, 77.2201], [28.6301, 77.2201], [28.6301, 77.22], [28.63, 77.22],
  ].map(([lat, lon]) => ({ lat, lon }));
  t.mock.method(globalThis, "fetch", async () => {
    attempts += 1;
    return attempts === 1 ? new Response(null, { status: 503 }) : Response.json({ elements: [{ geometry }] });
  });
  const result = await buildingFootprint({ lat: 28.63005, lng: 77.22005 });
  assert.equal(attempts, 2);
  assert.ok(result.found);
  assert.deepEqual(result.polygon.coordinates[0][0], [77.22, 28.63]);
});
