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
export type Site = Point & { name: string; city: string; discomCode: string };
export * from "./planning.js";
export * from "../data/india.js";
export * from "../data/dealers.js";
