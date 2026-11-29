ALTER TABLE "events" ADD COLUMN "event_date" date;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "activity_categories" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "feedback" ADD COLUMN "respondent" text;