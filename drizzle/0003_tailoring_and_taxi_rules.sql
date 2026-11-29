CREATE TABLE "research_signals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"descriptor" text,
	"venue_id" uuid,
	"external_id" text,
	"reason" text,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "taxi_rule" text DEFAULT 'preference' NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "taxi_riders" integer;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "ranking_weights" jsonb;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "taste_notes" text;--> statement-breakpoint
ALTER TABLE "research_signals" ADD CONSTRAINT "research_signals_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_signals" ADD CONSTRAINT "research_signals_venue_id_venues_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venues"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_signals" ADD CONSTRAINT "research_signals_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "research_signals_event_idx" ON "research_signals" USING btree ("event_id");