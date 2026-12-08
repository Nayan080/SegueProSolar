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
export type SolarResource = { source: "PVGIS" | "Regional planning estimate" | "Planning assumption"; monthly: MonthYield[] };
export function fallbackSolar(point: Point = { lat: 28.6139, lng: 77.2090 }): SolarResource {
  // Illustrative daily horizontal irradiation profiles, not a measured climatology.
  const daily = point.lat >= 23 ? [3.8, 4.6, 5.6, 6.4, 6.5, 5.9, 4.7, 4.6, 5.1, 4.9, 4.2, 3.6]
    : point.lng < 78 ? [5.1, 5.8, 6.3, 6.4, 6.1, 4.9, 4.1, 4.3, 4.9, 5.1, 4.9, 4.8]
    : [4.6, 5.3, 6.0, 6.2, 5.8, 4.8, 4.2, 4.4, 4.7, 4.4, 4.0, 4.1];
  const monthly = daily.map((value, i) => {
    const irradiation = value * [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][i];
    return { month: months[i], kwhPerKw: irradiation * .82, irradiation };
  });
  return { source: "Regional planning estimate", monthly };
}

export function monthlyEmi(principal: number, annualRate: number, years: number) {
  if (principal <= 0 || years <= 0) return 0;
  const periods = Math.round(years * 12);
  const rate = annualRate / 12;
  return rate ? principal * rate / -Math.expm1(-periods * Math.log1p(rate)) : principal / periods;
}

export type EstimateInput = {
  segment: InstallationSegment; mode: AssessmentMode; system: SystemType; panel: PanelType;
  mounting: "flush" | "elevated"; bill: number; tariff: number; areaSqm: number | null;
  sanctionedKw: number | null; gridCapKw: number | null; requestedKw: number | null;
  households: number; dcr: boolean; confirmStateTopUp: boolean; statePerKw: number; stateCap: number;
  delhi?: boolean; legacyGbi?: boolean;
  localRwaRate?: number;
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
  const demandKw = input.bill * 12 / input.tariff / Math.max(1, annualPerKw);
  const segmentCap = segment === "residential" ? 10 : segment === "rwa" || segment === "commercial" ? 500 : 100000;
  const grid = system !== "off-grid";
  const maxKw = Math.max(0, Math.min(segmentCap, input.areaSqm === null ? Infinity : areaCapacity(input.areaSqm, mode),
    grid ? input.sanctionedKw ?? Infinity : Infinity, grid ? input.gridCapKw ?? Infinity : Infinity));
  const kw = Math.floor((Math.min(maxKw, input.requestedKw ?? Math.ceil(demandKw * 10) / 10) + 1e-8) * 10) / 10;
  const rate = segment === "residential" ? (kw <= 5 ? 60000 : 55000) : { rwa: 55000, commercial: 45000, industrial: 40000 }[segment];
  const gross = Math.round(kw * rate * (1 + (input.panel === "Bifacial" ? .05 : input.panel === "Mono-PERC" ? -.035 : 0)
    + (system === "hybrid" ? .23 : system === "off-grid" ? .32 : 0) + (input.mounting === "elevated" ? .08 : 0)));
  const eligible = grid && mode === "rooftop" && input.dcr;
  const central = !eligible ? 0 : Math.round(segment === "residential" ? residentialSubsidy(kw)
    : segment === "rwa" ? 18000 * Math.min(kw, 500, input.households * 3) : 0);
  const localCapital = input.delhi
    ? segment === "rwa" ? (input.localRwaRate ?? 11000) * Math.min(kw, 500, input.households * 3)
      : segment === "residential" && !input.legacyGbi ? Math.min(input.stateCap || 78000, (input.statePerKw || 26000) * kw) : 0
    : segment === "residential" ? Math.min(input.stateCap, input.statePerKw * kw) : 0;
  const state = eligible && input.confirmStateTopUp ? Math.round(Math.min(localCapital, Math.max(0, gross - central))) : 0;
  const { gstCredit, firstYearTaxShield } = taxBenefits(gross, segment, input.incomeTaxRate, input.gstRate, grid && input.claimItc, input.halfYear);
  const net = Math.max(0, gross - central - state);
  const monthly = solar.monthly.map((month) => ({ ...month, kwh: Math.round(kw * month.kwhPerKw) }));
  const annualKwh = monthly.reduce((sum, month) => sum + month.kwh, 0);
  const firstYearGbi = input.delhi && input.legacyGbi && grid && mode === "rooftop" && segment === "residential"
    ? annualKwh * (kw <= 3 ? 3 : kw <= 10 ? 2 : 0) : 0;
  const savings = Math.min(input.bill * 12, annualKwh * input.tariff * (grid ? .9 : .8));
  const operatingCost = gross * .008;
  const cashFlow = [{ year: 0, total: -net }];
  let cumulative = -net;
  let payback: number | null = null;
  for (let year = 1; year <= 25; year++) {
    const recurring = savings * .995 ** (year - 1) * 1.03 ** (year - 1) - operatingCost * 1.03 ** (year - 1);
    const increment = recurring + (year <= 5 ? firstYearGbi * .995 ** (year - 1) : 0) + (year === 1 ? gstCredit + firstYearTaxShield : 0);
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
  return { kw, maxKw, gross, central, state, net, gstCredit, firstYearTaxShield, firstYearGbi, annualKwh, savings, operatingCost, payback, monthly, cashFlow, roi25, bom };
}
export type Estimate = ReturnType<typeof estimate>;
