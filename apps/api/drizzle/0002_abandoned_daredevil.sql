CREATE TABLE "order_milestones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"step_number" integer NOT NULL,
	"label" text NOT NULL,
	"percentage" integer NOT NULL,
	"amount_inr" integer NOT NULL,
	"status" text DEFAULT 'locked' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "seller_offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"dealer_id" uuid NOT NULL,
	"offer_price_inr" integer NOT NULL,
	"installation_fee_per_kw_inr" integer DEFAULT 0,
	"platform_commission_pct" numeric(4, 2) DEFAULT '5' NOT NULL,
	"fulfillment_mode" text NOT NULL,
	"stock_status" text DEFAULT 'in_stock' NOT NULL,
	"delivery_days" integer DEFAULT 5 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "spec_groups" (
	"id" text PRIMARY KEY NOT NULL,
	"category" text NOT NULL,
	"title" text NOT NULL,
	"capacity_kw" numeric(8, 2),
	"phase" text,
	"system_type" text,
	"requires_dcr" boolean DEFAULT false,
	"specs_schema_json" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "store_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_assessment_id" uuid,
	"checkout_mode" text NOT NULL,
	"assigned_dealer_id" uuid,
	"customer_name" text NOT NULL,
	"customer_phone" text NOT NULL,
	"site_location" geography(Point,4326),
	"discom_code" text,
	"gross_total_inr" integer NOT NULL,
	"estimated_subsidy_inr" integer DEFAULT 0,
	"net_payable_inr" integer NOT NULL,
	"platform_commission_inr" integer NOT NULL,
	"emi_monthly_inr" integer,
	"escrow_status" text DEFAULT 'pending_confirmation',
	"items_snapshot_json" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "store_products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"spec_group_id" text NOT NULL,
	"brand" text NOT NULL,
	"sku_code" text NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"is_waaree_benchmark" boolean DEFAULT false,
	"capacity_kw" numeric(8, 2),
	"wattage_wp" integer,
	"phase" text DEFAULT 'na',
	"system_type" text DEFAULT 'na',
	"is_dcr" boolean DEFAULT false,
	"is_almm_listed" boolean DEFAULT false,
	"mppt_min_v" integer,
	"mppt_max_v" integer,
	"battery_voltage_v" numeric(5, 1),
	"warranty_product_yrs" integer,
	"warranty_performance_yrs" integer,
	"mrp_inr" integer NOT NULL,
	"bom_items_json" jsonb DEFAULT '[]'::jsonb,
	"image_url" text,
	"is_active" boolean DEFAULT true,
	CONSTRAINT "store_products_sku_code_unique" UNIQUE("sku_code")
);
--> statement-breakpoint
ALTER TABLE "order_milestones" ADD CONSTRAINT "order_milestones_order_id_store_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."store_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seller_offers" ADD CONSTRAINT "seller_offers_product_id_store_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."store_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seller_offers" ADD CONSTRAINT "seller_offers_dealer_id_dealers_id_fk" FOREIGN KEY ("dealer_id") REFERENCES "public"."dealers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_orders" ADD CONSTRAINT "store_orders_site_assessment_id_site_assessments_id_fk" FOREIGN KEY ("site_assessment_id") REFERENCES "public"."site_assessments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_orders" ADD CONSTRAINT "store_orders_assigned_dealer_id_dealers_id_fk" FOREIGN KEY ("assigned_dealer_id") REFERENCES "public"."dealers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_products" ADD CONSTRAINT "store_products_spec_group_id_spec_groups_id_fk" FOREIGN KEY ("spec_group_id") REFERENCES "public"."spec_groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "order_milestones_step_uq" ON "order_milestones" USING btree ("order_id","step_number");--> statement-breakpoint
CREATE UNIQUE INDEX "seller_offers_product_dealer_uq" ON "seller_offers" USING btree ("product_id","dealer_id");
