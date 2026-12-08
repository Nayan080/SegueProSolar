import polygonClipping from "polygon-clipping";
import geodesic from "geographiclib-geodesic";
import type { Pair, Polygon, MultiPolygon } from "polygon-clipping";
import type { AssessmentMode, InstallationSegment, PanelType, Point, SystemType } from "./index.js";

const earth = 6371008.8;
const radians = Math.PI / 180;
export const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function ringArea(ring: Pair[]) {
  const polygon = geodesic.Geodesic.WGS84.Polygon(false);
  for (const [lng, lat] of ring) polygon.AddPoint(lat, lng);
  return Math.abs(polygon.Compute(false, true).area ?? 0);
}
const areaOf = (shape: MultiPolygon) => shape.reduce((sum, [outer, ...holes]) =>
  sum + ringArea(outer) - holes.reduce((area, hole) => area + ringArea(hole), 0), 0);

export function assessGeometry(site: Point[], obstacles: Point[][]) {
  if (site.length < 3) return { areaSqm: 0, excludedSqm: 0, usableSqm: 0 };
  // Clip overlapping exclusions to the site before measuring WGS84 ring areas.
  const coordinates = (points: Point[]): Polygon => [points.map(({ lat, lng }) => [lng, lat])];
  const boundary = polygonClipping.union(coordinates(site));
  const exclusions = obstacles.filter((ring) => ring.length >= 3);
  const areaSqm = areaOf(boundary);
  const remaining = exclusions.length ? areaOf(polygonClipping.difference(boundary, ...exclusions.map(coordinates))) : areaSqm;
  const usableSqm = Math.max(0, Math.min(areaSqm, remaining));
  return { areaSqm, excludedSqm: areaSqm - usableSqm, usableSqm };
}

export function distanceKm(a: Point, b: Point) {
  const haversine = Math.sin((b.lat - a.lat) * radians / 2) ** 2
    + Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin((b.lng - a.lng) * radians / 2) ** 2;
  return earth / 500 * Math.asin(Math.sqrt(Math.min(1, haversine)));
}

export const residentialSubsidy = (kw: number) => 30000 * Math.min(Math.max(0, kw), 2)
  + 18000 * Math.min(1, Math.max(0, kw - 2));
export function taxBenefits(base: number, segment: InstallationSegment, incomeTaxRate: number, gstRate: number, claimItc: boolean, halfYear: boolean) {
  const business = segment === "commercial" || segment === "industrial";
  const gstCredit = business && claimItc ? base - base / (1 + gstRate) : 0;
  return { gstCredit, firstYearTaxShield: business ? (base - gstCredit) * 0.4 * (halfYear ? 0.5 : 1) * incomeTaxRate : 0 };
}
export const areaCapacity = (sqm: number, mode: AssessmentMode) => Math.max(0, sqm) / (mode === "open_land" ? 18.21 : 8.36);
export const money = (amount: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);
export const number = (amount: number, digits = 0) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: digits }).format(amount);
export type MonthYield = { month: string; kwhPerKw: number; irradiation: number | null };
export type Roof = {
  quality: string; date: string | null; maxPanels: number; usableSqm: number | null;
  panelWatts: number; segments: { tilt: number; azimuth: number; areaSqm: number; sunshineHours: number | null }[];
  configs: { count: number; annualKwh: number }[];
};
export type SolarResource = { source: "PVGIS" | "Planning assumption"; monthly: MonthYield[]; roof: Roof | null; roofStatus: string };
export function fallbackSolar(): SolarResource {
  const monthly = [114, 117, 143, 147, 152, 120, 95, 99, 113, 129, 115, 106]
    .map((kwhPerKw, i) => ({ month: months[i], kwhPerKw, irradiation: null }));
  return { source: "Planning assumption", monthly, roof: null, roofStatus: "Draw the usable site area to improve sizing." };
}

export type EstimateInput = {
  segment: InstallationSegment; mode: AssessmentMode; system: SystemType; panel: PanelType;
  mounting: "flush" | "elevated"; bill: number; tariff: number; areaSqm: number | null;
  sanctionedKw: number | null; gridCapKw: number | null; requestedKw: number | null;
  households: number; dcr: boolean; confirmStateTopUp: boolean; statePerKw: number; stateCap: number;
  incomeTaxRate: number; gstRate: number; claimItc: boolean; halfYear: boolean;
};
export const defaultInputs: EstimateInput = {
  segment: "residential", mode: "rooftop", system: "on-grid", panel: "TOPCon", mounting: "flush",
  bill: 3000, tariff: 7, areaSqm: null, sanctionedKw: null, gridCapKw: null, requestedKw: null,
  households: 20, dcr: true, confirmStateTopUp: false, statePerKw: 0, stateCap: 0,
  incomeTaxRate: 0.25, gstRate: 0.12, claimItc: false, halfYear: false,
};
export function estimate(input: EstimateInput, solar: SolarResource) {
  const { segment, system, mode } = input;
  const annualPerKw = solar.monthly.reduce((sum, month) => sum + month.kwhPerKw, 0);
  const roofCap = solar.roof && mode === "rooftop" ? solar.roof.maxPanels * solar.roof.panelWatts / 1000 : Infinity;
  const demandKw = input.bill * 12 / input.tariff / Math.max(1, annualPerKw);
  const segmentCap = segment === "residential" ? 10 : segment === "rwa" || segment === "commercial" ? 500 : 100000;
  const grid = system !== "off-grid";
  const maxKw = Math.max(0, Math.min(segmentCap, roofCap, input.areaSqm === null ? Infinity : areaCapacity(input.areaSqm, mode),
    grid ? input.sanctionedKw ?? Infinity : Infinity, grid ? input.gridCapKw ?? Infinity : Infinity));
  const kw = Math.floor((Math.min(maxKw, input.requestedKw ?? Math.ceil(demandKw * 10) / 10) + 1e-8) * 10) / 10;
  const rate = segment === "residential" ? (kw <= 5 ? 60000 : 55000) : { rwa: 55000, commercial: 45000, industrial: 40000 }[segment];
  const gross = Math.round(kw * rate * (1 + (input.panel === "Bifacial" ? .05 : input.panel === "Mono-PERC" ? -.035 : 0)
    + (system === "hybrid" ? .23 : system === "off-grid" ? .32 : 0) + (input.mounting === "elevated" ? .08 : 0)));
  const eligible = grid && mode === "rooftop" && input.dcr;
  const central = !eligible ? 0 : Math.round(segment === "residential" ? residentialSubsidy(kw)
    : segment === "rwa" ? 18000 * Math.min(kw, 500, input.households * 3) : 0);
  const state = eligible && segment === "residential" && input.confirmStateTopUp && kw > 0
    ? Math.round(Math.min(input.stateCap, input.statePerKw * kw, Math.max(0, gross - central))) : 0;
  const { gstCredit, firstYearTaxShield } = taxBenefits(gross, segment, input.incomeTaxRate, input.gstRate, grid && input.claimItc, input.halfYear);
  const net = Math.max(0, gross - central - state);
  const config = mode === "rooftop" && solar.roof?.configs.filter((item) => item.count * solar.roof!.panelWatts / 1000 <= kw + .01)
    .sort((a, b) => b.count - a.count)[0];
  const expected = config && solar.roof ? config.annualKwh / (config.count * solar.roof.panelWatts / 1000) * kw : kw * annualPerKw;
  const monthly = solar.monthly.map((month) => ({ ...month, kwh: Math.round(expected * month.kwhPerKw / Math.max(1, annualPerKw)) }));
  const annualKwh = monthly.reduce((sum, month) => sum + month.kwh, 0);
  const savings = Math.min(input.bill * 12, annualKwh * input.tariff * (grid ? .9 : .8));
  const operatingCost = gross * .008;
  const cashFlow = [{ year: 0, total: -net }];
  let cumulative = -net;
  let payback: number | null = null;
  for (let year = 1; year <= 25; year++) {
    const recurring = savings * .995 ** (year - 1) * 1.03 ** (year - 1) - operatingCost * 1.03 ** (year - 1);
    const increment = recurring + (year === 1 ? gstCredit + firstYearTaxShield : 0);
    if (payback === null && kw > 0 && cumulative < 0 && cumulative + increment >= 0) payback = year - 1 + (-cumulative / increment);
    cumulative += increment;
    cashFlow.push({ year, total: Math.round(cumulative) });
  }
  const storage = system === "hybrid" ? .16 : system === "off-grid" ? .21 : 0;
  const components = [
    { name: `Solar modules · ${input.panel}`, share: .44 - storage * .7 },
    { name: `Inverter · ${system}`, share: .2 - storage * .3 },
    ...(storage ? [{ name: "Battery storage and protection", share: storage }] : []),
    { name: `Mounting · ${input.mounting === "flush" ? "flush tin-shed" : "elevated hot-dip GI"}`, share: .14 },
    { name: "AC/DC BOS and earthing", share: .15 },
    { name: grid ? "DISCOM metering and commissioning" : "Commissioning", share: .07 },
  ];
  const bom = components.map(({ name, share }) => ({ name, amount: Math.round(gross * share) }));
  bom[bom.length - 1].amount += gross - bom.reduce((sum, row) => sum + row.amount, 0);
  const roi25 = net > 0 ? 100 * cashFlow[25].total / net : null;
  return { kw, maxKw, gross, central, state, net, gstCredit, firstYearTaxShield, annualKwh, savings, operatingCost, payback, monthly, cashFlow, roi25, bom };
}
export type Estimate = ReturnType<typeof estimate>;
