import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import { multiPolygon } from "@turf/helpers";
import type { Point } from "../src/index.js";
import { discoms } from "./india.js";

export const delhiPolicy = "https://solar.delhi.gov.in/";
export const utilitySource = "Planning coverage; confirm the DISCOM printed on your bill.";

const boxes = [
  ["NDMC", "IN-DL", 77.171, 28.568, 77.246, 28.647],
  ["BYPL", "IN-DL", 77.246, 28.586, 77.331, 28.729],
  ["TPDDL", "IN-DL", 76.955, 28.683, 77.246, 28.843],
  ["BRPL", "IN-DL", 76.905, 28.409, 77.249, 28.683],
  ["PVVNL", "IN-UP", 77.332, 28.492, 77.624, 28.811],
] as const;

function makeGrid(code: string) {
  if (code === "PVVNL") return [[[[77.332, 28.492], [77.624, 28.492], [77.624, 28.811], [77.332, 28.811],
    [77.332, 28.585], [77.297, 28.585], [77.297, 28.522], [77.332, 28.522], [77.332, 28.492]]]];
  return boxes.filter(([name]) => name === code).map(([, , west, south, east, north]) =>
    [[[west, south], [east, south], [east, north], [west, north], [west, south]]]);
}
export type UtilityDetection = {
  countryCode: string; regionCode: string; utilityCode: string; currencyCode: string;
  priority: number; avgTariffLocal: number; source: string;
  centralSubsidyRules: { dcr?: boolean; firstTwoKwRate?: number; thirdKwRate?: number; cap?: number; rwaRate?: number };
  localSubsidyRules: { residentialRate?: number; residentialCap?: number; rwaRate?: number; rwaMaxKw?: number; legacyGbiRates?: number[]; legacyGbiYears?: number };
};
type UtilityRegion = UtilityDetection & { boundary: { type: "MultiPolygon"; coordinates: number[][][][] } };
export const utilityRegions: UtilityRegion[] = Array.from(new Set(boxes.map(([code]) => code))).map((utilityCode, priority) => ({
  countryCode: "IN", regionCode: utilityCode === "PVVNL" ? "IN-UP" : "IN-DL", utilityCode,
  currencyCode: "INR", priority, avgTariffLocal: discoms.find(({ code }) => code === utilityCode)!.homeRate,
  centralSubsidyRules: { dcr: true, firstTwoKwRate: 30000, thirdKwRate: 18000, cap: 78000, rwaRate: 18000 },
  localSubsidyRules: utilityCode === "PVVNL" ? { residentialRate: 15000, residentialCap: 30000 }
    : { residentialRate: 26000, residentialCap: 78000, rwaRate: 11000, rwaMaxKw: 500, legacyGbiRates: [3, 2], legacyGbiYears: 5 },
  boundary: multiPolygon(makeGrid(utilityCode)).geometry,
  source: "planning" as const,
}));

export function detectUtilityLocally({ lat, lng }: Point): UtilityDetection | null {
  const region = utilityRegions.find(({ boundary }) => booleanPointInPolygon([lng, lat], boundary, { ignoreBoundary: true }));
  if (!region) return null;
  const { boundary: _boundary, ...result } = region;
  return result;
}
