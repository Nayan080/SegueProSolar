CREATE TABLE "utility_regions" (
	"id" serial PRIMARY KEY NOT NULL,
	"country_code" varchar(2) NOT NULL,
	"region_code" text NOT NULL,
	"utility_code" text NOT NULL,
	"currency_code" varchar(3) NOT NULL,
	"avg_tariff_local" numeric(12, 4) NOT NULL,
	"central_subsidy_rules_json" jsonb NOT NULL,
	"local_subsidy_rules_json" jsonb NOT NULL,
	"boundary_geom" geometry(MultiPolygon,4326) NOT NULL,
	"source" text NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "utility_regions_code_source_uq" ON "utility_regions" USING btree ("country_code","region_code","utility_code","source");--> statement-breakpoint
CREATE INDEX "utility_regions_boundary_gix" ON "utility_regions" USING gist ("boundary_geom");