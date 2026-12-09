import { sql } from "drizzle-orm";
import { z } from "zod";
import { cities, dealerDirectory, defaultInputs, defaultSite, discoms, estimate, fallbackSolar,
  installationSegments, monthlyEmi } from "@segueprosolar/shared";
import { findDealers } from "../db/directory.js";
import { db } from "../db/client.js";
import { getCart, storeCatalog } from "../store.js";
import knowledge from "../../../../packages/shared/data/policy-kb.json" with { type: "json" };

const amount = z.number().nonnegative().max(1e8);
const capacity = z.number().positive().max(100_000);
const segment = z.enum(installationSegments);
const label = z.string().trim().min(1).max(100);
export const billSchema = z.object({
  discomCode: label.nullable(), state: label.nullable(), sanctionedLoadKw: capacity.nullable(),
  phase: z.enum(["single", "three"]).nullable(), monthlyBillInr: amount.nullable(), monthlyUnitsKwh: amount.nullable(),
  consumerCategory: segment.nullable(), confidence: z.number().min(0).max(1).nullable(),
});
export const quoteSchema = z.object({
  vendorName: label.nullable(), capacityKw: capacity.nullable(), totalPriceInr: amount.positive().nullable(),
  panelBrand: label.nullable(), isDcrMentioned: z.boolean().nullable(), inverterBrand: label.nullable(),
  includedItems: z.array(label).max(30), missingItems: z.array(label).max(20),
});
export const intentSchema = z.object({
  location: label.nullable(), discomCode: label.nullable(), bill: amount.nullable(), requestedKw: capacity.nullable(),
  budget: amount.nullable(), households: z.number().int().positive().max(100000).nullable(), hybrid: z.boolean(),
  segment: segment.nullable(), language: z.enum(["en", "hi", "hinglish"]),
});
export type Bill = z.infer<typeof billSchema>;
export type Quote = z.infer<typeof quoteSchema>;
type Intent = z.infer<typeof intentSchema>;
type Site = { lat: number; lng: number; name: string; discomCode: string };

const landmarks: Site[] = [
  { name: "Saket", lat: 28.5245, lng: 77.2066, discomCode: "BRPL" },
  { name: "Rohini", lat: 28.732, lng: 77.104, discomCode: "TPDDL" },
  { name: "Dwarka", lat: 28.592, lng: 77.046, discomCode: "BRPL" },
  { name: "Laxmi Nagar", lat: 28.6325, lng: 77.278, discomCode: "BYPL" },
  ...cities,
];

function utilityCode(text: string) {
  return discoms.find(row => new RegExp(`\\b${row.code}\\b`, "i").test(text))?.code ?? null;
}

function numeric(text: string, pattern: RegExp) {
  const value = text.match(pattern)?.[1];
  if (!value) return null;
  const result = Number(value.replaceAll(",", ""));
  return Number.isFinite(result) && result >= 0 && result <= 1e8 ? result : null;
}

export function localIntent(text: string): Intent {
  const location = landmarks.find(row => text.toLowerCase().includes(row.name.toLowerCase()))?.name
    ?? (/\bdelhi\b|दिल्ली/i.test(text) ? "New Delhi" : null);
  return {
    location, discomCode: utilityCode(text),
    bill: numeric(text, /(?:monthly\s+bill|bill(?:\s+amount)?)\s*[:=]?\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)/i) ??
      numeric(text, /(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)\s*(?:monthly\s+)?bill/i),
    requestedKw: numeric(text, /([\d.]+)\s*kW\b/i),
    budget: numeric(text, /budget\s*[:=]?\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)/i),
    households: numeric(text, /([\d,]+)\s*(?:households|flats|dwellings)/i),
    hybrid: /hybrid|battery|power cut|बिजली कटौती/i.test(text),
    segment: /rwa|housing society|सोसायटी/i.test(text) ? "rwa" : /industrial/i.test(text) ? "industrial"
      : /commercial|business/i.test(text) ? "commercial" : null,
    language: /[\u0900-\u097f]/.test(text) ? "hi" : /\b(me|mein|batao|kitni|ghar|chahiye)\b/i.test(text) ? "hinglish" : "en",
  };
}

export function localBill(text: string): Bill {
  const discomCode = utilityCode(text);
  return {
    discomCode, state: discoms.find(row => row.code === discomCode)?.state ?? null,
    sanctionedLoadKw: numeric(text, /sanctioned\s+load\s*[:=]?\s*([\d.]+)\s*kW\b/i),
    phase: /(?:3|three)[\s-]*phase/i.test(text) ? "three" : /(?:1|single)[\s-]*phase/i.test(text) ? "single" : null,
    monthlyBillInr: localIntent(text).bill ?? numeric(text, /(?:amount due|total payable)\s*[:=]?\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)/i),
    monthlyUnitsKwh: numeric(text, /([\d,]+(?:\.\d+)?)\s*(?:units|kWh)\b/i),
    consumerCategory: localIntent(text).segment ?? (/domestic|residential/i.test(text) ? "residential" : null),
    confidence: null,
  };
}

export const bomChecks = [
  { item: "ACDB", pattern: /\bac[\s/-]*db\b|ac distribution box/i },
  { item: "DCDB", pattern: /\bdc[\s/-]*db\b|dc distribution box/i },
  { item: "earthing", pattern: /earth(?:ing| pit)/i },
  { item: "lightning arrestor", pattern: /lightning arres[st]or|lightning protection/i },
  { item: "five-year maintenance", pattern: /(?:5|five)[\s-]*years?\s*(?:comprehensive\s*)?(?:maintenance|cmc|o\s*&\s*m)/i },
];

export function localQuote(text: string): Quote {
  return {
    vendorName: text.match(/(?:^|\n)\s*vendor\s*:\s*([^\n]{2,100})/i)?.[1]?.trim() ?? null,
    capacityKw: numeric(text, /([\d.]+)\s*kW(?:p)?\b/i),
    totalPriceInr: numeric(text, /(?:total(?: price)?|quote(?:d price)?)\s*[:=]?\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)/i),
    panelBrand: text.match(/(?:^|\n)\s*panel brand\s*:\s*([^\n]{2,100})/i)?.[1]?.trim() ?? null,
    inverterBrand: text.match(/(?:^|\n)\s*inverter brand\s*:\s*([^\n]{2,100})/i)?.[1]?.trim() ?? null,
    isDcrMentioned: /non[\s-]*dcr|not dcr/i.test(text) ? false : /\bDCR\b/i.test(text) ? true : null,
    includedItems: [], missingItems: [],
  };
}

function resolveSite(location: string | null, code: string | null) {
  const match = location ? landmarks.find(row => row.name.toLowerCase() === location.toLowerCase()) : undefined;
  const utility = discoms.find(row => row.code === code?.toUpperCase());
  const point = match ?? landmarks.find(row => row.discomCode === utility?.code);
  const selectedCode = utility?.code ?? match?.discomCode ?? "";
  return { ...point ?? defaultSite, name: point?.name ?? (utility?.state || "Illustrative India estimate"),
    discomCode: selectedCode };
}

export function plan(site: Site, input: {
  segment: z.infer<typeof segment>; bill: number | null; load?: number | null; kw?: number | null;
  hybrid?: boolean; households?: number | null;
}) {
  const utility = discoms.find(row => row.code === site.discomCode);
  const solar = fallbackSolar(site);
  const model = estimate({
    ...defaultInputs, segment: input.segment, system: input.hybrid ? "hybrid" : "on-grid",
    bill: input.bill ?? 0, requestedKw: input.kw ?? null, sanctionedKw: input.load ?? null,
    households: input.households ?? 0,
    tariff: (input.segment === "commercial" || input.segment === "industrial" ? utility?.businessRate : utility?.homeRate) ?? 7,
    delhi: utility?.state === "Delhi", confirmStateTopUp: !!utility, statePerKw: utility?.statePerKw ?? 0, stateCap: utility?.stateCap ?? 0,
  }, solar);
  return { kw: model.kw, gross: model.gross, central: model.central, state: model.state,
    net: model.net, emi: Math.round(monthlyEmi(model.net, .09, 5)), payback: input.bill === null ? null : model.payback,
    monthlyBill: input.bill, source: solar.source };
}

export function scanBill(bill: Bill) {
  const site = resolveSite(null, bill.discomCode);
  const category = bill.consumerCategory ?? "residential";
  const inputs = new URLSearchParams({ source: "ai", segment: category });
  if (bill.monthlyBillInr !== null) inputs.set("bill", String(bill.monthlyBillInr));
  if (bill.sanctionedLoadKw !== null) inputs.set("load", String(bill.sanctionedLoadKw));
  if (site.discomCode) inputs.set("discom", site.discomCode);
  const estimate = bill.monthlyBillInr !== null ? plan(site, { segment: category, bill: bill.monthlyBillInr, load: bill.sanctionedLoadKw }) : null;
  return { bill, estimate, planner: `/planner?${inputs}` };
}

export type VendorStatus = "deactivated" | "listed" | "unconfirmed";
const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

export async function vendorTrust(vendorName: string | null): Promise<VendorStatus> {
  const name = normalize(vendorName ?? "");
  if (name.length < 3) return "unconfirmed";
  if (process.env.DATABASE_URL) {
    try {
      const result = await db.execute<{ status: VendorStatus }>(sql`
        SELECT 'deactivated' AS status FROM deactivated_vendors WHERE regexp_replace(lower(name), '[^a-z0-9]', '', 'g') = ${name}
        UNION ALL
        SELECT 'listed' AS status FROM dealers WHERE NOT is_demo AND verified_at IS NOT NULL
          AND regexp_replace(lower(name), '[^a-z0-9]', '', 'g') = ${name}
      `);
      if (result.rows.some(row => row.status === "deactivated")) return "deactivated";
      if (result.rows.some(row => row.status === "listed")) return "listed";
      return "unconfirmed";
    } catch { return "unconfirmed"; }
  }
  return dealerDirectory.some(row => row.currentList && normalize(row.name) === name) ? "listed" : "unconfirmed";
}

export function matchedKit(kw: number, hybrid: boolean, allowClosest = false) {
  const items = getCart({ recommendedKw: kw, segment: "residential", systemType: hybrid ? "hybrid" : "on_grid",
    lat: defaultSite.lat, lng: defaultSite.lng, discomCode: "" });
  const exact = storeCatalog.find(row => row.id === items[0]?.id && (row.category === "solar_kit" || row.category === "hybrid_battery"));
  const match = exact ?? (allowClosest ? storeCatalog.filter(row => row.category === (hybrid ? "hybrid_battery" : "solar_kit"))
    .sort((a, b) => Math.abs(a.capacityKw - kw) - Math.abs(b.capacityKw - kw) || a.price - b.price)[0] : undefined);
  return match ? { ...match, href: `/store?product=${match.id}&from=ai` } : null;
}

export function auditQuote(quote: Quote, vendor: VendorStatus, rawText: string, residential: boolean, hybrid = false) {
  const wattPrice = quote.totalPriceInr && quote.capacityKw ? quote.totalPriceInr / (quote.capacityKw * 1000) : null;
  const reference = quote.capacityKw ? plan(defaultSite, { bill: null, kw: quote.capacityKw,
    segment: residential ? "residential" : "commercial", hybrid }) : null;
  const baseline = reference?.kw && quote.capacityKw && Math.abs(reference.kw - quote.capacityKw) <= .11
    ? reference.gross / (reference.kw * 1000) : null;
  const benchmark = baseline && wattPrice !== null
    ? wattPrice > baseline * 1.3 ? "Overpriced" : wattPrice > baseline * 1.1 ? "Slightly High" : "Fair" : null;
  const flags = [
    ...(vendor === "deactivated" ? ["Vendor matched a deactivated registry entry. Confirm current status with the official portal before proceeding."] : []),
    ...(residential && quote.isDcrMentioned === false ? ["Non-DCR modules are ineligible for PM Surya Ghar central assistance."] : []),
    ...(residential && quote.isDcrMentioned === null ? ["DCR status is unconfirmed. Ask for module and cell documentation."] : []),
  ];
  const evidence = quote.includedItems.join("\n") + "\n" + rawText;
  for (const check of bomChecks) {
    if ((!residential && check.item === "five-year maintenance")) continue;
    if (!check.pattern.test(evidence) || check.pattern.test(quote.missingItems.join("\n"))
      || new RegExp(`(?:no|excludes?|without)\\s+${check.item.replaceAll("-", "[- ]")}`, "i").test(rawText)) {
      flags.push(`${check.item} inclusion is unconfirmed. Ask for written scope.`);
    }
  }
  return { quote, vendor, wattPrice, baseline, benchmark, flags,
    kit: quote.capacityKw && residential ? matchedKit(quote.capacityKw, hybrid, true) : null };
}

export async function advisor(input: Intent) {
  const site = resolveSite(input.location, input.discomCode);
  const category = input.segment ?? "residential";
  const model = input.bill !== null || input.requestedKw !== null ? plan(site, {
    segment: category, bill: input.bill, kw: input.requestedKw, hybrid: input.hybrid, households: input.households,
  }) : null;
  const kit = category === "residential" && model && model.kw > 0 ? matchedKit(model.kw, input.hybrid, true) : null;
  const alternatives = kit ? storeCatalog.filter(row => row.id !== kit.id && row.specGroupId === kit.specGroupId)
    .sort((a, b) => a.price - b.price).slice(0, 4).map(row => ({ ...row, href: `/store?product=${row.id}&from=ai` })) : [];
  const dealerResult = model && model.kw > 0 && site.discomCode ? await findDealers({
    point: site, kw: model.kw, segment: category, discomCode: site.discomCode, central: model.central,
    state: model.state, eligibleOnly: false, radius: 150, sort: "distance",
  }) : null;
  const dealerMatches = dealerResult?.dealers.slice(0, 3).map(({ name, km, net, eligible }) => ({ name, km, net, eligible })) ?? [];
  const params = new URLSearchParams({ source: "ai", segment: category });
  if (site.discomCode) {
    params.set("discom", site.discomCode);
    params.set("lat", String(site.lat));
    params.set("lng", String(site.lng));
  }
  if (input.requestedKw !== null) params.set("kw", String(input.requestedKw));
  if (input.bill !== null) params.set("bill", String(input.bill));
  if (input.households) params.set("households", String(input.households));
  if (input.hybrid) params.set("system", "hybrid");
  return { site, model, kit, alternatives, dealerMatches, budget: input.budget, language: input.language,
    needsHouseholds: category === "rwa" && !input.households, planner: `/planner?${params}` };
}

export function policyContext(question: string) {
  const text = question.toLowerCase().replace(/\b([\d]+),([\d]+)\b/g, "$1$2");
  const broad = new Set(["delhi", "subsidy", "सब्सिडी", "दिल्ली", "surya ghar", "panel", "module"]);
  const ranked = knowledge.chunks.map(chunk => ({
    chunk, score: chunk.keywords.reduce((score, word) => score + (text.includes(word) ? broad.has(word) ? 1 : word.length + 2 : 0), 0),
  })).filter(row => row.score > 0).sort((a, b) => b.score - a.score);
  return ranked.filter(row => row.score >= (ranked[0]?.score ?? 0) / 3).slice(0, 3).map(row => row.chunk);
}

export const kbVersion = knowledge.version;
