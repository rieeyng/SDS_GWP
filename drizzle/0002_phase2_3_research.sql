ALTER TABLE "event_candidates" ADD COLUMN "origin" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "event_candidates" ADD COLUMN "price_per_person_aed" double precision;--> statement-breakpoint
ALTER TABLE "event_candidates" ADD COLUMN "price_basis" "pricing_basis" DEFAULT 'net' NOT NULL;--> statement-breakpoint
ALTER TABLE "event_candidates" ADD COLUMN "price_uplift_percent" double precision;--> statement-breakpoint
ALTER TABLE "event_candidates" ADD COLUMN "price_source" "fact_source";--> statement-breakpoint
ALTER TABLE "event_candidates" ADD COLUMN "price_source_url" text;--> statement-breakpoint
ALTER TABLE "event_candidates" ADD COLUMN "package_details" text;--> statement-breakpoint
ALTER TABLE "event_candidates" ADD COLUMN "fare_override_aed" double precision;--> statement-breakpoint
ALTER TABLE "event_candidates" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "mandatory_categories" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "transport_notes" text;--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "categories" jsonb DEFAULT '[]'::jsonb NOT NULL;