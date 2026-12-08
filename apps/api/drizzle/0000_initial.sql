CREATE EXTENSION IF NOT EXISTS postgis;
--> statement-breakpoint

CREATE TABLE "site_assessments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid,
  "address" text,
  "location" geography(Point,4326) NOT NULL,
  "polygon" geography(Polygon,4326),
  "usable_area_sqm" numeric(14,2),
  "mode" varchar(20) DEFAULT 'rooftop' NOT NULL,
  "solar_api_quality" varchar(10),
  "solar_api_date" timestamp with time zone,
  "recommended_kw" numeric(10,2),
  "annual_kwh" numeric(14,2),
  "segment" varchar(20) DEFAULT 'residential' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "site_assessments_mode_check" CHECK ("site_assessments"."mode" in ('rooftop','open_land')),
  CONSTRAINT "site_assessments_segment_check" CHECK ("site_assessments"."segment" in ('residential','rwa','commercial','industrial'))
);
--> statement-breakpoint
CREATE TABLE "discom_tariffs" (
  "id" serial PRIMARY KEY NOT NULL,
  "state" varchar(100) NOT NULL,
  "discom_code" varchar(30) NOT NULL,
  "discom_name" text NOT NULL,
  "segment" varchar(20) NOT NULL,
  "avg_tariff_inr" numeric(8,2) NOT NULL,
  "max_net_metering_kw" numeric(10,2),
  "state_subsidy_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "source_url" text,
  "verified_at" timestamp with time zone,
  CONSTRAINT "discom_tariffs_segment_check" CHECK ("discom_tariffs"."segment" in ('residential','rwa','commercial','industrial'))
);
--> statement-breakpoint
CREATE TABLE "dealers" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "tier" varchar(30) NOT NULL,
  "headquarters_location" geography(Point,4326) NOT NULL,
  "service_radius_km" numeric(8,2) NOT NULL,
  "empaneled_discoms" text[] DEFAULT '{}'::text[] NOT NULL,
  "almm_dcr_certified" boolean DEFAULT false NOT NULL,
  "panel_brands" text[] DEFAULT '{}'::text[] NOT NULL,
  "inverter_brands" text[] DEFAULT '{}'::text[] NOT NULL,
  "min_kw" numeric(10,2) DEFAULT '1' NOT NULL,
  "max_kw" numeric(10,2) NOT NULL,
  "price_per_kw_res_inr" integer,
  "price_per_kw_ci_inr" integer,
  "workmanship_warranty_yrs" numeric(4,1),
  "performance_warranty_yrs" numeric(4,1),
  "avg_install_days" integer,
  "rating" numeric(2,1),
  "is_demo" boolean DEFAULT true NOT NULL,
  "source_url" text,
  "verified_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "dealers_tier_check" CHECK ("dealers"."tier" in ('national_epc','manufacturer_network','local_empaneled')),
  CONSTRAINT "dealers_positive_radius_check" CHECK ("dealers"."service_radius_km" > 0),
  CONSTRAINT "dealers_kw_range_check" CHECK ("dealers"."max_kw" >= "dealers"."min_kw")
);
--> statement-breakpoint
CREATE TABLE "quote_comparisons" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "assessment_id" uuid NOT NULL,
  "dealer_id" uuid NOT NULL,
  "gross_cost_inr" numeric(14,2) NOT NULL,
  "subsidy_inr" numeric(14,2) DEFAULT '0' NOT NULL,
  "net_cost_inr" numeric(14,2) NOT NULL,
  "payback_years" numeric(6,2),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "quote_comparisons_assessment_id_site_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "site_assessments"("id") ON DELETE cascade,
  CONSTRAINT "quote_comparisons_dealer_id_dealers_id_fk" FOREIGN KEY ("dealer_id") REFERENCES "dealers"("id") ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX "site_assessments_location_gix" ON "site_assessments" USING gist ("location");
--> statement-breakpoint
CREATE INDEX "site_assessments_polygon_gix" ON "site_assessments" USING gist ("polygon");
--> statement-breakpoint
CREATE UNIQUE INDEX "discom_tariffs_discom_segment_uq" ON "discom_tariffs" USING btree ("discom_code","segment");
--> statement-breakpoint
CREATE UNIQUE INDEX "dealers_name_uq" ON "dealers" USING btree ("name");
--> statement-breakpoint
CREATE INDEX "dealers_headquarters_location_gix" ON "dealers" USING gist ("headquarters_location");
--> statement-breakpoint
CREATE INDEX "dealers_tier_idx" ON "dealers" USING btree ("tier");
--> statement-breakpoint
CREATE INDEX "quote_comparisons_assessment_idx" ON "quote_comparisons" USING btree ("assessment_id");
