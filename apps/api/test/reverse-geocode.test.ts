import assert from "node:assert/strict";
import test from "node:test";
import { reverseGeocode } from "../src/providers.js";

test("reverse lookup keeps the clicked coordinate and maps its address to a DISCOM", async (context) => {
  const point = { lat: 28.66923456, lng: 77.45387654 };
  context.mock.method(globalThis, "fetch", async (resource: URL) => {
    assert.ok(resource.pathname.endsWith("/reverse"));
    assert.equal(resource.searchParams.get("lat"), "28.669235");
    assert.equal(resource.searchParams.get("lon"), "77.453877");
    assert.equal(resource.searchParams.get("format"), "jsonv2");
    assert.equal(resource.searchParams.get("addressdetails"), "1");
    return Response.json({
      display_name: "Rajnagar, Ghaziabad, Uttar Pradesh, 201001, India", lat: "28.66930", lon: "77.45395",
      address: { suburb: "Rajnagar", city: "Ghaziabad", state_district: "Ghaziabad", state: "Uttar Pradesh", postcode: "201001", country_code: "in" },
    });
  });
  const site = await reverseGeocode(point);
  assert.equal(site?.lat, point.lat);
  assert.equal(site?.lng, point.lng);
  assert.equal(site?.locality, "Rajnagar");
  assert.equal(site?.state, "Uttar Pradesh");
  assert.equal(site?.pin, "201001");
  assert.equal(site?.discomCode, "PVVNL");
});
