CREATE TABLE "dues_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session" text NOT NULL,
	"amount_kobo" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dues_sessions_session_key" UNIQUE("session"),
	CONSTRAINT "dues_sessions_session_format" CHECK ("dues_sessions"."session" ~ '^[0-9]{4}/[0-9]{4}$'),
	CONSTRAINT "dues_sessions_amount_positive" CHECK ("dues_sessions"."amount_kobo" > 0)
);
--> statement-breakpoint
ALTER TABLE "hostel_requests" ADD COLUMN "move_in" text;--> statement-breakpoint
ALTER TABLE "hostel_requests" ADD COLUMN "contact_phone" text;--> statement-breakpoint
CREATE UNIQUE INDEX "hostel_requests_one_open_key" ON "hostel_requests" USING btree ("member_id") WHERE "hostel_requests"."status" in ('submitted', 'reviewing');--> statement-breakpoint
ALTER TABLE "hostel_requests" ADD CONSTRAINT "hostel_requests_contact_phone_format" CHECK ("hostel_requests"."contact_phone" is null or "hostel_requests"."contact_phone" ~ '^\+234[789][01][0-9]{8}$');--> statement-breakpoint
ALTER TABLE "hostel_requests" ADD CONSTRAINT "hostel_requests_move_in_length" CHECK ("hostel_requests"."move_in" is null or char_length("hostel_requests"."move_in") between 1 and 40);
--> statement-breakpoint
-- Hand-written: the app deletes unanswered CBT questions (routes/cbt-admin.ts). DELETE is never a
-- default privilege (docs/db-roles.md), so the migration that needs it grants it. mssn_app exists
-- only where docs/db-roles.sql has been run; elsewhere (local branches, tests) there is nothing to grant.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mssn_app') THEN
    GRANT DELETE ON public.cbt_questions TO mssn_app;
  END IF;
END
$$;
