import type { IndiaAddress, Point, Site } from "../src/index.js";
import { distanceKm } from "../src/planning.js";

export const subsidySource = "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2010133&lang=1&reg=6";
export const upPolicy = "https://invest.up.gov.in/wp-content/uploads/2025/03/Final-Policy-Highlight_240325.pdf#page=55";
export const netMeteringSource = "https://goaelectricity.gov.in/Regulations/Rights%20of%20Consumers%20%28Amendment%201%29%202021.pdf#page=3";

// Energy-only planning inputs. The regulator links are for checking the current
// order and sanctioned-load rules. Supply areas cannot be inferred from a city centre.
export const discoms = [
  ["PVVNL", "Paschimanchal Vidyut Vitran Nigam", "Uttar Pradesh", 6.5, 8.5, "https://pvvnl.org/public/en/20/53/Tarrif-Order", 500],
  ["MVVNL", "Madhyanchal Vidyut Vitran Nigam", "Uttar Pradesh", 6.5, 8.5, "https://www.uprvunl.org/sites/default/files/Public%20Notice/Letter_No.%20276-with-all-attachment-06.07.2026.pdf#page=9", 500],
  ["NPCL", "Noida Power Company", "Uttar Pradesh", 6.5, 8.5, "https://www.uperc.org/", 500],
  ["NDMC", "New Delhi Municipal Council", "Delhi", 6.5, 8.5, "https://www.ndmc.gov.in/", 500],
  ["BRPL", "BSES Rajdhani Power", "Delhi", 6.5, 8.5, "https://www.derc.gov.in/", 500],
  ["BYPL", "BSES Yamuna Power", "Delhi", 6.5, 8.5, "https://www.derc.gov.in/", 500],
  ["TPDDL", "Tata Power Delhi Distribution", "Delhi", 6.5, 8.5, "https://www.derc.gov.in/", 500],
  ["DHBVN", "Dakshin Haryana Bijli Vitran Nigam", "Haryana", 6.5, 8.3, "https://herc.gov.in/", 500],
  ["MSEDCL", "Maharashtra State Electricity Distribution", "Maharashtra", 9.3, 11.5, "https://merc.gov.in/", 500],
  ["AEML", "Adani Electricity Mumbai", "Maharashtra", 8.2, 10.3, "https://merc.gov.in/", 500],
  ["UGVCL", "Uttar Gujarat Vij Company", "Gujarat", 5.8, 8.2, "https://www.gercin.org/tariff_schedule", 500],
  ["TORRENT_AHD", "Torrent Power Ahmedabad", "Gujarat", 6, 8.6, "https://www.gercin.org/tariff_schedule", 500],
  ["JVVNL", "Jaipur Vidyut Vitran Nigam", "Rajasthan", 7, 8.5, "https://rerc.rajasthan.gov.in/", 500],
  ["BESCOM", "Bangalore Electricity Supply Company", "Karnataka", 7, 8.5, "https://kerc.karnataka.gov.in/", 500],
  ["TNPDCL", "TNPDCL (formerly TANGEDCO distribution)", "Tamil Nadu", 6, 9.5, "https://www.tnerc.tn.gov.in/", 500],
  ["TGSPDCL", "Southern Power Distribution Company of Telangana", "Telangana", 7, 9.3, "https://tgerc.telangana.gov.in/", 500],
].map(([code, name, state, homeRate, businessRate, source, planningKw]) => ({
  code, name, state, homeRate, businessRate, source, planningKw,
  statePerKw: state === "Uttar Pradesh" ? 15000 : 0,
  stateCap: state === "Uttar Pradesh" ? 30000 : 0,
  stateNote: state === "Uttar Pradesh" ? "UP publishes ₹15,000/kW up to ₹30,000 for qualifying residential rooftop systems. Confirm availability before including it." : "Check current state and utility programmes for any additional support.",
})) as { code: string; name: string; state: string; homeRate: number; businessRate: number; source: string; planningKw: number; statePerKw: number; stateCap: number; stateNote: string }[];

const cityRows = [
  ["Ghaziabad", 28.6692, 77.4538, "PVVNL", "201001"],
  ["Noida", 28.5708, 77.3271, "PVVNL", "201301"],
  ["Greater Noida", 28.4744, 77.5040, "NPCL", "201310"],
  ["Meerut", 28.9845, 77.7064, "PVVNL", "250001"],
  ["Lucknow", 26.8467, 80.9462, "MVVNL", "226001"],
  ["New Delhi", 28.6139, 77.2090, "NDMC", "110001", "Delhi"],
  ["East Delhi", 28.6284, 77.2923, "BYPL", "110092"],
  ["North Delhi", 28.7196, 77.1367, "TPDDL", "110034"],
  ["Gurugram", 28.4595, 77.0266, "DHBVN", "122001", "Gurgaon"],
  ["Faridabad", 28.4089, 77.3178, "DHBVN", "121001"],
  ["Pune", 18.5204, 73.8567, "MSEDCL", "411001"],
  ["Mumbai", 19.1197, 72.8464, "AEML", "400053"],
  ["Ahmedabad", 23.0225, 72.5714, "TORRENT_AHD", "380001"],
  ["Gandhinagar", 23.2156, 72.6369, "UGVCL", "382010"],
  ["Jaipur", 26.9124, 75.7873, "JVVNL", "302001"],
  ["Bengaluru", 12.9716, 77.5946, "BESCOM", "560001", "Bangalore"],
  ["Hyderabad", 17.3850, 78.4867, "TGSPDCL", "500001"],
  ["Chennai", 13.0827, 80.2707, "TNPDCL", "600001"],
] as const;
export const cities = cityRows.map(([city, lat, lng, discomCode, pin, ...extra]) => ({
  name: city, city, lat, lng, discomCode, pin, aliases: [pin, ...extra],
  state: discoms.find(({ code }) => code === discomCode)?.state,
  approximate: true,
}));
export const defaultSite: Site = cities.find(({ city }) => city === "New Delhi")!;
export function knownPlace(query: string): Site | undefined {
  const trimmed = query.trim().toLowerCase().replace(/,\s*india$/, "");
  return cities.find(({ city, aliases }) => [city, ...aliases].some((value) => value.toLowerCase() === trimmed));
}
export function nearestUtility(point: Point, maxDistance = 65): string {
  const nearest = cities.map((city) => ({ code: city.discomCode, km: distanceKm(city, point) })).sort((a, b) => a.km - b.km)[0];
  return nearest.km <= maxDistance ? nearest.code : "";
}

const normalized = (value = "") => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export function inferIndianDiscom(address: IndiaAddress): string {
  const state = normalized(address.state);
  const sameState = (name?: string) => !state || normalized(name) === state || (state.includes("delhi") && name === "Delhi");
  const eligible = cities.filter((city) => sameState(city.state));
  const text = ` ${[address.locality, address.city, address.district].map(normalized).join(" ")} `;
  const knownPin = eligible.find((city) => city.pin === address.pin);
  const code = (candidate: string) => eligible.some(({ discomCode }) => discomCode === candidate) ? candidate : "";
  if (text.includes(" greater noida ")) return code("NPCL");
  if (knownPin) return knownPin.discomCode;
  if (text.includes(" gautam buddha nagar ") || text.includes(" gautam buddh nagar ")) {
    return text.includes(" noida ") ? code("PVVNL") : "";
  }
  // These cities contain several service territories. Confirm the utility from the bill
  // when the address does not name a known service area or match an indexed PIN.
  const ambiguous = ["Mumbai", "New Delhi", "Ahmedabad"];
  for (const city of eligible) {
    if (ambiguous.includes(city.city)) continue;
    const names = [city.city, ...city.aliases.filter((alias) => !/^\d/.test(alias))];
    if (names.some((name) => text.includes(` ${normalized(name)} `))) return city.discomCode;
  }
  return "";
}
export const presets = [
  { label: "3 kW Home", city: "New Delhi", segment: "residential", kw: 3, bill: 3000 },
  { label: "10 kW Commercial", city: "Pune", segment: "commercial", kw: 10, bill: 18000 },
  { label: "100 kW Factory", city: "Ahmedabad", segment: "industrial", kw: 100, bill: 150000 },
] as const;
