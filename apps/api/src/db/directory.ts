import { dealerDirectory, matchDealers } from "@segueprosolar/shared";
import type { Dealer, DealerQuery } from "@segueprosolar/shared";
import { sql } from "drizzle-orm";
import { db } from "./client.js";

type MatchRow = {
  name: string; tier: Dealer["tier"]; lat: number; lng: number; km: number; service_radius_km: string;
  empaneled_discoms: string[]; min_kw: string; max_kw: string; price_per_kw_res_inr: number | null;
  price_per_kw_ci_inr: number | null; panel_brands: string[]; inverter_brands: string[];
  workmanship_warranty_yrs: string | null; performance_warranty_yrs: string | null;
  avg_install_days: number | null; rating: string | null; source_url: string | null; verified_at: Date | null;
};
let unavailableUntil = 0;
export async function findDealers(query: DealerQuery) {
  if (process.env.DATABASE_URL && Date.now() > unavailableUntil) {
    try {
      const site = sql`ST_SetSRID(ST_MakePoint(${query.point.lng}, ${query.point.lat}),4326)::geography`;
      const response = await db.execute<MatchRow>(sql`
        SELECT name, tier, service_radius_km, empaneled_discoms, min_kw, max_kw,
          price_per_kw_res_inr, price_per_kw_ci_inr, panel_brands, inverter_brands,
          workmanship_warranty_yrs, performance_warranty_yrs, avg_install_days, rating, source_url, verified_at,
          ST_Y(headquarters_location::geometry) AS lat, ST_X(headquarters_location::geometry) AS lng,
          ST_Distance(headquarters_location, ${site}) / 1000 AS km
        FROM dealers WHERE is_demo = false AND ${query.kw} BETWEEN min_kw AND max_kw
          AND ST_DWithin(headquarters_location, ${site}, ${(query.radius ?? 5000) * 1000})
          AND ST_DWithin(headquarters_location, ${site}, service_radius_km * 1000)
      `);
      if (response.rows.length || (await db.execute(sql`SELECT 1 FROM dealers WHERE is_demo = false LIMIT 1`)).rows.length) {
        const value = (x: string | null) => x === null ? null : Number(x);
        const candidates = response.rows.map((row): Dealer => ({
          id: row.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name: row.name, tier: row.tier, lat: row.lat, lng: row.lng,
          city: dealerDirectory.find((dealer) => dealer.name === row.name)?.city ?? "India",
          minKw: Number(row.min_kw), maxKw: Number(row.max_kw), serviceRadiusKm: Number(row.service_radius_km),
          source: row.source_url ?? "", listedFor: row.empaneled_discoms, currentList: row.verified_at !== null,
          homeRate: row.price_per_kw_res_inr ?? 60000, businessRate: row.price_per_kw_ci_inr ?? 45000,
          panelBrands: row.panel_brands, inverterBrands: row.inverter_brands, workmanship: value(row.workmanship_warranty_yrs),
          performance: value(row.performance_warranty_yrs), installDays: row.avg_install_days, rating: value(row.rating),
        }));
        return { source: "PostGIS", dealers: matchDealers(query, candidates, new Map(response.rows.map((row) => [row.name, row.km]))) };
      }
    } catch {
      unavailableUntil = Date.now() + 10000;
    }
  }
  return { source: "Built-in directory", dealers: matchDealers(query) };
}
