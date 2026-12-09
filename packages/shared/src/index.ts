export const installationSegments = ["residential", "rwa", "commercial", "industrial"] as const;
export type InstallationSegment = (typeof installationSegments)[number];

export const assessmentModes = ["rooftop", "open_land"] as const;
export type AssessmentMode = (typeof assessmentModes)[number];

export const dealerTiers = ["national_epc", "manufacturer_network", "local_empaneled"] as const;
export type DealerTier = (typeof dealerTiers)[number];

export const systemTypes = ["on-grid", "hybrid", "off-grid"] as const;
export const panelTypes = ["Mono-PERC", "TOPCon", "Bifacial"] as const;
export type SystemType = (typeof systemTypes)[number];
export type PanelType = (typeof panelTypes)[number];
export type Point = { lat: number; lng: number };
export type IndiaAddress = { locality?: string; city?: string; district?: string; state?: string; pin?: string };
export type Site = Point & IndiaAddress & { name: string; city: string; discomCode: string; approximate?: boolean };
export function isIndiaPoint({ lat, lng }: Point) {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= 6 && lat <= 38 && lng >= 67 && lng <= 99;
}
export * from "./planning.js";
export * from "../data/india.js";
export * from "../data/dealers.js";
export * from "../data/utilities.js";
export * from "./indian-input.js";
