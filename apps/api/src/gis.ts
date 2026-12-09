import { assessGeometry, detectUtilityLocally } from "@segueprosolar/shared";
import type { Point, UtilityDetection } from "@segueprosolar/shared";
import { sql } from "drizzle-orm";
import { db } from "./db/client.js";
import { cache } from "./providers.js";

export async function detectUtility(point: Point): Promise<UtilityDetection | null> {
  if (process.env.DATABASE_URL) {
    try {
      const result = await db.execute<{
        country_code: string; region_code: string; utility_code: string; currency_code: string;
        avg_tariff_local: string; source: string; priority: number;
        central_subsidy_rules_json: UtilityDetection["centralSubsidyRules"];
        local_subsidy_rules_json: UtilityDetection["localSubsidyRules"];
      }>(sql`
        SELECT country_code, region_code, utility_code, currency_code, avg_tariff_local, source, priority,
          central_subsidy_rules_json, local_subsidy_rules_json FROM utility_regions
        WHERE ST_Contains(boundary_geom, ST_SetSRID(ST_MakePoint(${point.lng}, ${point.lat}), 4326))
        ORDER BY CASE WHEN source = 'planning' THEN 1 ELSE 0 END, priority, utility_code LIMIT 1
      `);
      const row = result.rows[0];
      if (row) return { countryCode: row.country_code, regionCode: row.region_code, utilityCode: row.utility_code,
        currencyCode: row.currency_code, avgTariffLocal: Number(row.avg_tariff_local), source: row.source, priority: row.priority,
        centralSubsidyRules: row.central_subsidy_rules_json, localSubsidyRules: row.local_subsidy_rules_json };
    } catch { /* The local polygons keep estimates available without PostGIS. */ }
  }
  return detectUtilityLocally(point);
}

export type BuildingResult = { found: false; reason: "unmapped" | "unavailable" } | {
  found: true; polygon: { type: "Polygon"; coordinates: number[][][] }; areaSqm: number; areaSqft: number; source: "OpenStreetMap";
};
type Way = { geometry?: Point[] };
const buildingCache = cache<string, BuildingResult>(900000);

function edgeDistance(point: Point, polygon: Point[]) {
  const xScale = 111195 * Math.cos(point.lat * Math.PI / 180);
  const project = ({ lat, lng }: Point) => [(lng - point.lng) * xScale, (lat - point.lat) * 111195];
  let inside = false;
  let distance = Infinity;
  for (let i = 1; i < polygon.length; i++) {
    const [ax, ay] = project(polygon[i - 1]), [bx, by] = project(polygon[i]);
    if ((ay > 0) !== (by > 0) && ax + (bx - ax) * (-ay) / (by - ay) > 0) inside = !inside;
    const x = bx - ax, y = by - ay;
    const lengthSquared = x * x + y * y;
    const t = lengthSquared ? Math.min(1, Math.max(0, -(ax * x + ay * y) / lengthSquared)) : 0;
    distance = Math.min(distance, Math.hypot(ax + t * x, ay + t * y));
  }
  return inside ? 0 : distance;
}

export function selectBuilding(point: Point, ways: Way[]): BuildingResult {
  const candidates = ways.flatMap(({ geometry }) => {
    if (!geometry || geometry.length < 4 || geometry.length > 200 || geometry.some(({ lat, lng }) => !Number.isFinite(lat) || !Number.isFinite(lng))) return [];
    const first = geometry[0], last = geometry.at(-1)!;
    if (first.lat !== last.lat || first.lng !== last.lng) return [];
    const distance = edgeDistance(point, geometry);
    if (distance > 20) return [];
    try {
      const areaSqm = assessGeometry(geometry, []).areaSqm;
      return areaSqm > 0 ? [{ geometry, distance, areaSqm }] : [];
    } catch { return []; }
  }).sort((a, b) => a.distance - b.distance || a.areaSqm - b.areaSqm);
  const found = candidates[0];
  if (!found) return { found: false, reason: "unmapped" };
  return {
    found: true, polygon: { type: "Polygon", coordinates: [found.geometry.map(({ lng, lat }) => [lng, lat])] },
    areaSqm: found.areaSqm, areaSqft: found.areaSqm * 10.7639, source: "OpenStreetMap",
  };
}

const verifiedLocalFootprints = (() => {
  try {
    const parsed: unknown = JSON.parse(process.env.DELHI_BUILDING_FOOTPRINTS_JSON ?? "[]");
    return Array.isArray(parsed) ? parsed as Way[] : [];
  } catch { return []; }
})();

export async function buildingFootprint(point: Point): Promise<BuildingResult> {
  return buildingCache(`${point.lat.toFixed(6)},${point.lng.toFixed(6)}`, async () => {
    if (point.lat >= 28.40 && point.lat <= 28.90 && point.lng >= 76.83 && point.lng <= 77.35) {
      const local = selectBuilding(point, verifiedLocalFootprints);
      if (local.found) return local;
    }
    const mirrors = [...new Set([process.env.OVERPASS_URL, "https://overpass-api.de/api/interpreter",
      "https://overpass.kumi.systems/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"].filter((url): url is string => !!url))];
    let unmapped = false;
    for (const mirror of mirrors) {
      try {
        const response = await fetch(mirror, {
          method: "POST", signal: AbortSignal.timeout(5000),
          body: new URLSearchParams({ data: `[out:json][timeout:5];way["building"](around:35,${point.lat},${point.lng});out geom;` }),
        });
        if (!response.ok) throw new Error("Overpass unavailable");
        const result = (await response.json()) as { elements?: Array<{ geometry?: Array<{ lat: number; lon: number }> }>; remark?: string };
        if (result.remark || !Array.isArray(result.elements)) throw new Error("Overpass returned incomplete data");
        const ways = result.elements.map(way => ({ geometry: way.geometry?.map(({ lat, lon }) => ({ lat, lng: lon })) }));
        const building = selectBuilding(point, ways);
        if (building.found) return building;
        unmapped = true;
      } catch { continue; }
    }
    if (unmapped) return { found: false, reason: "unmapped" } as const;
    throw new Error("All Overpass endpoints unavailable");
  }).catch(() => ({ found: false, reason: "unavailable" }));
}
