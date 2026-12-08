import { fallbackSolar, inferIndianDiscom, isIndiaPoint, knownPlace, months } from "@segueprosolar/shared";
import type { IndiaAddress, Point, Site, SolarResource, MonthYield } from "@segueprosolar/shared";

async function remote<T>(url: URL, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(6500) });
  if (!response.ok) throw new Error(`Provider returned HTTP ${response.status}`);
  return response.json() as Promise<T>;
}
export function cache<K, V>(ttl: number) {
  const entries = new Map<K, { expires: number; value: Promise<V> }>();
  return async (key: K, read: () => Promise<V>): Promise<V> => {
    const existing = entries.get(key);
    if (existing && existing.expires > Date.now()) return existing.value;
    if (entries.size >= 500) entries.delete(entries.keys().next().value!);
    const value = Promise.resolve().then(read);
    entries.set(key, { expires: Date.now() + ttl, value });
    try { return await value; } catch (error) {
      if (entries.get(key)?.value === value) entries.delete(key);
      throw error;
    }
  };
}
const geocodeCache = cache<string, Site[]>(86400000);
const reverseCache = cache<string, Site | null>(86400000);
let nextNominatimRequest = 0;
type NominatimPlace = { display_name?: string; lat?: string; lon?: string; address?: Record<string, string>; };
function toSite(name: string, address: IndiaAddress, point: Point): Site {
  return { ...address, city: address.city ?? address.locality ?? address.district ?? address.state ?? "India", ...point, name, discomCode: inferIndianDiscom(address) };
}
function nominatimAddress(row: NominatimPlace): IndiaAddress {
  const address = row.address ?? {};
  return {
    locality: address.neighbourhood ?? address.suburb ?? address.city_district ?? address.quarter ?? address.hamlet,
    city: address.city ?? address.town ?? address.village ?? address.municipality,
    district: address.state_district ?? address.county,
    state: address.state ?? address.union_territory,
    pin: address.postcode,
  };
}
async function nominatim<T>(method: "search" | "reverse", params: Record<string, string>) {
  const search = new URL(process.env.NOMINATIM_URL ?? "https://nominatim.openstreetmap.org/search");
  const url = method === "reverse" ? new URL(process.env.NOMINATIM_REVERSE_URL ?? "reverse", search) : search;
  const now = Date.now();
  const wait = Math.max(0, nextNominatimRequest - now);
  if (wait > 3300) throw new Error("Address lookup is busy. Wait a moment and retry.");
  nextNominatimRequest = now + wait + 1100;
  if (wait) await new Promise((done) => setTimeout(done, wait));
  url.search = new URLSearchParams({ ...params, format: "jsonv2", addressdetails: "1", "accept-language": "en" }).toString();
  return remote<T>(url, { headers: { "User-Agent": process.env.NOMINATIM_USER_AGENT || "SegueProSolar/1.0" } });
}
export async function geocode(query: string): Promise<Site[]> {
  const fallback = knownPlace(query);
  return geocodeCache(query.toLowerCase(), async () => {
    const term: Record<string, string> = /^\d{6}$/.test(query) ? { postalcode: query } : { q: query };
    const rows = await nominatim<NominatimPlace[]>("search", { ...term, countrycodes: "in", limit: "6" });
    const sites = rows.flatMap((row) => {
      const point = { lat: Number(row.lat), lng: Number(row.lon) };
      return row.display_name && isIndiaPoint(point) ? [toSite(row.display_name, nominatimAddress(row), point)] : [];
    });
    return sites.length ? sites.slice(0, 5) : fallback ? [fallback] : [];
  }).catch((error: unknown) => {
    if (fallback) return [fallback];
    throw error;
  });
}

export async function reverseGeocode(point: Point): Promise<Site | null> {
  const lat = point.lat.toFixed(6), lon = point.lng.toFixed(6);
  const found = await reverseCache(`${lat},${lon}`, async () => {
    const row = await nominatim<NominatimPlace>("reverse", { lat, lon, zoom: "18" });
    if (!row.display_name || row.address?.country_code !== "in") return null;
    return toSite(row.display_name, nominatimAddress(row), point);
  });
  return found ? { ...found, ...point } : null;
}

type PvgisRow = { month: number; E_m: number; "H(i)_m": number };
const yieldCache = cache<string, MonthYield[]>(3600000);
export async function pvgis(point: Point, mode = "rooftop"): Promise<MonthYield[]> {
  const params = new URLSearchParams({
    lat: (Math.round(point.lat * 20) / 20).toFixed(2), lon: (Math.round(point.lng * 20) / 20).toFixed(2), peakpower: "1", loss: "14", outputformat: "json",
    mountingplace: mode === "open_land" ? "free" : "building",
    optimalinclination: "1",
  });
  return yieldCache(params.toString(), async () => {
    const isVercel = process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV);
    const service = process.env.INTERNAL_SOLAR_ENGINE_URL || (isVercel ? undefined : process.env.SOLAR_ENGINE_URL);
    if (service) {
      try {
        const url = new URL("/yield", service);
        url.search = params.toString();
        const result = await remote<{ monthly: MonthYield[] }>(url);
        if (result.monthly.length === 12) return result.monthly;
      } catch { /* use the TypeScript provider directly */ }
    }
    const url = new URL("PVcalc", process.env.PVGIS_BASE_URL ?? "https://re.jrc.ec.europa.eu/api/v5_3/");
    url.search = params.toString();
    const result = await remote<{ outputs: { monthly: { fixed: PvgisRow[] } } }>(url);
    const rows = result.outputs.monthly.fixed;
    if (rows.length !== 12 || rows.some((row, i) => row.month !== i + 1 || !Number.isFinite(row.E_m) || !Number.isFinite(row["H(i)_m"]))) throw new Error("Invalid PVGIS response");
    return rows.map((row, i) => ({ month: months[i], kwhPerKw: row.E_m, irradiation: row["H(i)_m"] }));
  });
}

export async function getSolar(point: Point, mode: string): Promise<SolarResource> {
  if (process.env.SOLAR_PROVIDER_MODE === "mock") return fallbackSolar(point);
  try { return { source: "PVGIS", monthly: await pvgis(point, mode) }; }
  catch { return fallbackSolar(point); }
}
