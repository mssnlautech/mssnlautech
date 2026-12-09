CREATE TYPE "public"."dawrah_attendance_source" AS ENUM('self', 'import', 'admin');--> statement-breakpoint
CREATE TABLE "dawrah_attendance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"attendee_id" uuid NOT NULL,
	"day_number" smallint NOT NULL,
	"present" boolean DEFAULT true NOT NULL,
	"source" "dawrah_attendance_source" DEFAULT 'self' NOT NULL,
	"marked_by" uuid,
	"checked_in_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dawrah_attendance_attendee_day_key" UNIQUE("attendee_id","day_number")
);
--> statement-breakpoint
CREATE TABLE "dawrah_attendees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"official_name" text NOT NULL,
	"email" text NOT NULL,
	"phone_number" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dawrah_attendees_email_key" UNIQUE("email"),
	CONSTRAINT "dawrah_attendees_name_length" CHECK (char_length("dawrah_attendees"."official_name") between 3 and 120),
	CONSTRAINT "dawrah_attendees_email_format" CHECK ("dawrah_attendees"."email" = lower("dawrah_attendees"."email") and "dawrah_attendees"."email" ~ '^[^[:space:]@]+@[^[:space:]@]+$' and char_length("dawrah_attendees"."email") <= 254),
	CONSTRAINT "dawrah_attendees_phone_format" CHECK ("dawrah_attendees"."phone_number" ~ '^\+[1-9][0-9]{7,14}$')
);
--> statement-breakpoint
CREATE TABLE "dawrah_certificates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"verification_code" text DEFAULT 'DW-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)) NOT NULL,
	"attendee_id" uuid NOT NULL,
	"official_name" text NOT NULL,
	"attended_days" smallint NOT NULL,
	"total_days" smallint NOT NULL,
	"issued_on" date NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dawrah_certificates_code_key" UNIQUE("verification_code"),
	CONSTRAINT "dawrah_certificates_attendee_key" UNIQUE("attendee_id"),
	CONSTRAINT "dawrah_certificates_code_format" CHECK ("dawrah_certificates"."verification_code" = upper("dawrah_certificates"."verification_code") and char_length("dawrah_certificates"."verification_code") >= 12),
	CONSTRAINT "dawrah_certificates_name_length" CHECK (char_length("dawrah_certificates"."official_name") between 3 and 120),
	CONSTRAINT "dawrah_certificates_attended_range" CHECK ("dawrah_certificates"."attended_days" between 1 and 3),
	CONSTRAINT "dawrah_certificates_total_range" CHECK ("dawrah_certificates"."total_days" between 1 and 3)
);
--> statement-breakpoint
CREATE TABLE "dawrah_days" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"day_number" smallint NOT NULL,
	"title" text NOT NULL,
	"check_in_code" text,
	"is_open" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dawrah_days_day_number_key" UNIQUE("day_number"),
	CONSTRAINT "dawrah_days_day_number_range" CHECK ("dawrah_days"."day_number" between 1 and 3),
	CONSTRAINT "dawrah_days_title_length" CHECK (char_length("dawrah_days"."title") between 2 and 80),
	CONSTRAINT "dawrah_days_code_format" CHECK ("dawrah_days"."check_in_code" is null or "dawrah_days"."check_in_code" ~ '^[A-Z0-9-]{4,32}$')
);
--> statement-breakpoint
ALTER TABLE "dawrah_attendance" ADD CONSTRAINT "dawrah_attendance_attendee_id_dawrah_attendees_id_fk" FOREIGN KEY ("attendee_id") REFERENCES "public"."dawrah_attendees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dawrah_attendance" ADD CONSTRAINT "dawrah_attendance_day_number_dawrah_days_day_number_fk" FOREIGN KEY ("day_number") REFERENCES "public"."dawrah_days"("day_number") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "dawrah_attendance" ADD CONSTRAINT "dawrah_attendance_marked_by_members_id_fk" FOREIGN KEY ("marked_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dawrah_certificates" ADD CONSTRAINT "dawrah_certificates_attendee_id_dawrah_attendees_id_fk" FOREIGN KEY ("attendee_id") REFERENCES "public"."dawrah_attendees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dawrah_attendance_day_idx" ON "dawrah_attendance" USING btree ("day_number");--> statement-breakpoint
CREATE INDEX "dawrah_attendance_marked_by_idx" ON "dawrah_attendance" USING btree ("marked_by");--> statement-breakpoint
CREATE INDEX "dawrah_attendees_phone_idx" ON "dawrah_attendees" USING btree ("phone_number");--> statement-breakpoint
INSERT INTO "dawrah_days" ("day_number", "title", "is_open") VALUES
	(1, 'Day 1', false),
	(2, 'Day 2', false),
	(3, 'Day 3', false)
ON CONFLICT ("day_number") DO NOTHING;