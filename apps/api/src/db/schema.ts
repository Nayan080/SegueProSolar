import { sql } from "drizzle-orm";
import { boolean, check, customType, index, integer, jsonb, numeric, pgTable, serial, text, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

// PostGIS geography columns are declared as custom SQL types because Drizzle's
// core PostgreSQL schema builder does not yet model geography natively.
const geographyPoint = customType<{ data: string }>({ dataType: () => "geography(Point,4326)" });
const geographyPolygon = customType<{ data: string }>({ dataType: () => "geography(Polygon,4326)" });
const utilityBoundary = customType<{ data: string }>({ dataType: () => "geometry(MultiPolygon,4326)" });

export const utilityRegionsTable = pgTable("utility_regions", {
  id: serial("id").primaryKey(),
  countryCode: varchar("country_code", { length: 2 }).notNull(),
  regionCode: text("region_code").notNull(),
  utilityCode: text("utility_code").notNull(),
  currencyCode: varchar("currency_code", { length: 3 }).notNull(),
  avgTariffLocal: numeric("avg_tariff_local", { precision: 12, scale: 4 }).notNull(),
  centralSubsidyRules: jsonb("central_subsidy_rules_json").notNull(),
  localSubsidyRules: jsonb("local_subsidy_rules_json").notNull(),
  boundaryGeom: utilityBoundary("boundary_geom").notNull(),
  source: text("source").notNull(),
  priority: integer("priority").notNull().default(0),
}, (t) => [
  uniqueIndex("utility_regions_code_source_uq").on(t.countryCode, t.regionCode, t.utilityCode, t.source),
  index("utility_regions_boundary_gix").using("gist", t.boundaryGeom),
]);

export const siteAssessments = pgTable("site_assessments", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id"),
  address: text("address"),
  location: geographyPoint("location").notNull(),
  polygon: geographyPolygon("polygon"),
  usableAreaSqm: numeric("usable_area_sqm", { precision: 14, scale: 2 }),
  mode: varchar("mode", { length: 20 }).notNull().default("rooftop"),
  solarApiQuality: varchar("solar_api_quality", { length: 10 }),
  solarApiDate: timestamp("solar_api_date", { withTimezone: true }),
  recommendedKw: numeric("recommended_kw", { precision: 10, scale: 2 }),
  annualKwh: numeric("annual_kwh", { precision: 14, scale: 2 }),
  segment: varchar("segment", { length: 20 }).notNull().default("residential"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("site_assessments_location_gix").using("gist", t.location),
  index("site_assessments_polygon_gix").using("gist", t.polygon),
  check("site_assessments_mode_check", sql`${t.mode} in ('rooftop','open_land')`),
  check("site_assessments_segment_check", sql`${t.segment} in ('residential','rwa','commercial','industrial')`),
]);

export const discomTariffs = pgTable("discom_tariffs", {
  id: serial("id").primaryKey(),
  state: varchar("state", { length: 100 }).notNull(),
  discomCode: varchar("discom_code", { length: 30 }).notNull(),
  discomName: text("discom_name").notNull(),
  segment: varchar("segment", { length: 20 }).notNull(),
  avgTariffInr: numeric("avg_tariff_inr", { precision: 8, scale: 2 }).notNull(),
  maxNetMeteringKw: numeric("max_net_metering_kw", { precision: 10, scale: 2 }),
  stateSubsidyJson: jsonb("state_subsidy_json").notNull().default({}),
  sourceUrl: text("source_url"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
}, (t) => [
  uniqueIndex("discom_tariffs_discom_segment_uq").on(t.discomCode, t.segment),
  check("discom_tariffs_segment_check", sql`${t.segment} in ('residential','rwa','commercial','industrial')`),
]);

export const dealers = pgTable("dealers", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  tier: varchar("tier", { length: 30 }).notNull(),
  headquartersLocation: geographyPoint("headquarters_location").notNull(),
  serviceRadiusKm: numeric("service_radius_km", { precision: 8, scale: 2 }).notNull(),
  empaneledDiscoms: text("empaneled_discoms").array().notNull().default([]),
  almmDcrCertified: boolean("almm_dcr_certified").notNull().default(false),
  panelBrands: text("panel_brands").array().notNull().default([]),
  inverterBrands: text("inverter_brands").array().notNull().default([]),
  minKw: numeric("min_kw", { precision: 10, scale: 2 }).notNull().default("1"),
  maxKw: numeric("max_kw", { precision: 10, scale: 2 }).notNull(),
  pricePerKwResInr: integer("price_per_kw_res_inr"),
  pricePerKwCiInr: integer("price_per_kw_ci_inr"),
  workmanshipWarrantyYrs: numeric("workmanship_warranty_yrs", { precision: 4, scale: 1 }),
  performanceWarrantyYrs: numeric("performance_warranty_yrs", { precision: 4, scale: 1 }),
  avgInstallDays: integer("avg_install_days"),
  rating: numeric("rating", { precision: 2, scale: 1 }),
  isDemo: boolean("is_demo").notNull().default(true),
  sourceUrl: text("source_url"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("dealers_name_uq").on(t.name),
  index("dealers_headquarters_location_gix").using("gist", t.headquartersLocation),
  index("dealers_tier_idx").on(t.tier),
  check("dealers_tier_check", sql`${t.tier} in ('national_epc','manufacturer_network','local_empaneled')`),
  check("dealers_positive_radius_check", sql`${t.serviceRadiusKm} > 0`),
  check("dealers_kw_range_check", sql`${t.maxKw} >= ${t.minKw}`),
]);

export const quoteComparisons = pgTable("quote_comparisons", {
  id: uuid("id").defaultRandom().primaryKey(),
  assessmentId: uuid("assessment_id").notNull().references(() => siteAssessments.id, { onDelete: "cascade" }),
  dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "restrict" }),
  grossCostInr: numeric("gross_cost_inr", { precision: 14, scale: 2 }).notNull(),
  subsidyInr: numeric("subsidy_inr", { precision: 14, scale: 2 }).notNull().default("0"),
  netCostInr: numeric("net_cost_inr", { precision: 14, scale: 2 }).notNull(),
  paybackYears: numeric("payback_years", { precision: 6, scale: 2 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("quote_comparisons_assessment_idx").on(t.assessmentId)]);
