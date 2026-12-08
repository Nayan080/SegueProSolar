import { fallbackSolar, inferIndianDiscom, isIndiaPoint, knownPlace, months } from "@segueprosolar/shared";
import type { IndiaAddress, Point, Site, SolarResource, Roof, MonthYield } from "@segueprosolar/shared";

async function remote<T>(url: URL, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(6500) });
  if (!response.ok) throw new Error(`Provider returned HTTP ${response.status}`);
  return response.json() as Promise<T>;
}
function cache<K, V>(ttl: number) {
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
type GooglePlace = { formattedAddress?: string; displayName?: { text: string }; location?: { latitude: number; longitude: number }; addressComponents?: { shortText: string; longText?: string; types: string[] }[] };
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
function googleAddress(place: GooglePlace): IndiaAddress {
  const part = (type: string) => {
    const component = place.addressComponents?.find(({ types }) => types.includes(type));
    return component?.longText ?? component?.shortText;
  };
  return { locality: part("sublocality_level_1") ?? part("sublocality"), city: part("locality"), district: part("administrative_area_level_3") ?? part("administrative_area_level_2"), state: part("administrative_area_level_1"), pin: part("postal_code") };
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
  return remote<T>(url, { headers: { "User-Agent": process.env.NOMINATIM_USER_AGENT || "SegueProSolar/1.0 solar-planner" } });
}
export async function geocode(query: string): Promise<Site[]> {
  const fallback = knownPlace(query);
  return geocodeCache(query.toLowerCase(), async () => {
    const googleKey = process.env.GOOGLE_MAPS_API_KEY;
    if (googleKey) {
      try {
        const result = await remote<{ places?: GooglePlace[] }>(new URL("https://places.googleapis.com/v1/places:searchText"), {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Goog-Api-Key": googleKey, "X-Goog-FieldMask": "places.formattedAddress,places.displayName,places.location,places.addressComponents" },
          body: JSON.stringify({ textQuery: `${query}, India`, regionCode: "IN", pageSize: 5 }),
        });
        const places = (result.places ?? []).flatMap((place) => {
          if (!place.location || !place.addressComponents?.some((part) => part.types.includes("country") && part.shortText === "IN")) return [];
          const point = { lat: place.location.latitude, lng: place.location.longitude };
          return isIndiaPoint(point) ? [toSite(place.formattedAddress ?? place.displayName?.text ?? query, googleAddress(place), point)] : [];
        });
        if (places.length) return places.slice(0, 5);
      } catch { /* continue with the configured OSM provider */ }
    }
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
export async function pvgis(point: Point, roof?: Roof | null, mode = "rooftop"): Promise<MonthYield[]> {
  const segment = roof?.segments.slice().sort((a, b) => b.areaSqm - a.areaSqm)[0];
  const params = new URLSearchParams({
    lat: point.lat.toFixed(4), lon: point.lng.toFixed(4), peakpower: "1", loss: "14", outputformat: "json",
    mountingplace: mode === "open_land" ? "free" : "building",
    ...(segment ? { angle: String(Math.round(segment.tilt)), aspect: String(Math.round(segment.azimuth) - 180) } : { optimalinclination: "1" }),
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

type GoogleRoof = {
  imageryQuality: string; imageryDate?: { year: number; month: number; day: number };
  center?: { latitude: number; longitude: number };
  boundingBox?: { sw: { latitude: number; longitude: number }; ne: { latitude: number; longitude: number } };
  solarPotential?: {
    maxArrayPanelsCount: number; maxArrayAreaMeters2: number; panelCapacityWatts: number;
    roofSegmentStats?: { pitchDegrees: number; azimuthDegrees: number; stats: { areaMeters2: number; sunshineQuantiles?: number[] } }[];
    solarPanelConfigs?: { panelsCount: number; yearlyEnergyDcKwh: number }[];
  };
};
async function googleRoof(point: Point, key: string): Promise<Roof | null> {
  const url = new URL("https://solar.googleapis.com/v1/buildingInsights:findClosest");
  url.search = new URLSearchParams({ "location.latitude": String(point.lat), "location.longitude": String(point.lng), requiredQuality: "BASE", key }).toString();
  const result = await remote<GoogleRoof>(url);
  const bounds = result.boundingBox;
  const potential = result.solarPotential;
  if (!bounds || !potential || !potential.panelCapacityWatts || !potential.maxArrayPanelsCount) return null;
  if (point.lat < bounds.sw.latitude || point.lat > bounds.ne.latitude || point.lng < bounds.sw.longitude || point.lng > bounds.ne.longitude) return null;
  const date = result.imageryDate;
  return {
    quality: result.imageryQuality, date: date ? [date.year, date.month, date.day].map((n) => String(n).padStart(2, "0")).join("-") : null,
    maxPanels: potential.maxArrayPanelsCount, usableSqm: potential.maxArrayAreaMeters2 ?? null,
    panelWatts: potential.panelCapacityWatts,
    segments: (potential.roofSegmentStats ?? []).map(({ pitchDegrees, azimuthDegrees, stats }) => ({ tilt: pitchDegrees, azimuth: azimuthDegrees, areaSqm: stats.areaMeters2, sunshineHours: stats.sunshineQuantiles?.[5] ?? null })),
    configs: (potential.solarPanelConfigs ?? []).filter((config) => config.panelsCount > 0).map(({ panelsCount, yearlyEnergyDcKwh }) => ({ count: panelsCount, annualKwh: yearlyEnergyDcKwh * .86 })),
  };
}
export async function getSolar(point: Point, mode: string): Promise<SolarResource> {
  const key = process.env.GOOGLE_SOLAR_API_KEY || process.env.GOOGLE_MAPS_API_KEY;
  let roof: Roof | null = null;
  let roofStatus = mode === "open_land" ? "Draw the boundary of the usable land." : "Automatic roof scans are unavailable. Draw your roof to estimate usable area and solar generation.";
  if (process.env.SOLAR_PROVIDER_MODE === "mock") return fallbackSolar();
  if (mode === "rooftop" && key) {
    roof = await googleRoof(point, key).catch(() => null);
    roofStatus = roof ? "Google Solar found roof imagery for this pin." : "No Google roof scan for this pin. Draw the roof to measure it.";
  }
  try { return { source: "PVGIS", monthly: await pvgis(point, roof, mode), roof, roofStatus }; }
  catch { return { ...fallbackSolar(), roof, roofStatus }; }
}
