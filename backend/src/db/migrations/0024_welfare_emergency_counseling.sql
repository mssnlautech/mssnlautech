CREATE TYPE "public"."counseling_author" AS ENUM('member', 'welfare');--> statement-breakpoint
CREATE TYPE "public"."counseling_status" AS ENUM('open', 'responded', 'closed');--> statement-breakpoint
CREATE TYPE "public"."counseling_topic" AS ENUM('academic_stress', 'family', 'faith', 'relationships', 'mental_health', 'financial', 'other');--> statement-breakpoint
CREATE TYPE "public"."counselor_preference" AS ENUM('brother', 'sister');--> statement-breakpoint
CREATE TYPE "public"."emergency_request_status" AS ENUM('pending', 'approved', 'declined');--> statement-breakpoint
CREATE TYPE "public"."emergency_type" AS ENUM('financial_hardship', 'medical', 'accommodation', 'bereavement', 'other');--> statement-breakpoint
CREATE TABLE "counseling_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"thread_id" uuid NOT NULL,
	"author" "counseling_author" NOT NULL,
	"body" text NOT NULL,
	"staff_member_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "counseling_messages_body_length" CHECK (char_length("counseling_messages"."body") between 1 and 3000),
	CONSTRAINT "counseling_messages_member_has_no_staff" CHECK ("counseling_messages"."author" = 'welfare' or "counseling_messages"."staff_member_id" is null)
);
--> statement-breakpoint
CREATE TABLE "counseling_threads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text DEFAULT 'CNS-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)) NOT NULL,
	"member_key" text NOT NULL,
	"topic" "counseling_topic" NOT NULL,
	"counselor_preference" "counselor_preference",
	"status" "counseling_status" DEFAULT 'open' NOT NULL,
	"counselor_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "counseling_threads_reference_key" UNIQUE("reference"),
	CONSTRAINT "counseling_threads_reference_upper" CHECK ("counseling_threads"."reference" = upper("counseling_threads"."reference")),
	CONSTRAINT "counseling_threads_member_key_format" CHECK ("counseling_threads"."member_key" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "counselors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"focus" text DEFAULT '' NOT NULL,
	"available" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "counselors_name_length" CHECK (char_length("counselors"."name") between 3 and 120),
	CONSTRAINT "counselors_focus_length" CHECK (char_length("counselors"."focus") <= 200)
);
--> statement-breakpoint
CREATE TABLE "emergency_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text DEFAULT 'EMG-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)) NOT NULL,
	"member_id" uuid NOT NULL,
	"type" "emergency_type" NOT NULL,
	"details" text NOT NULL,
	"amount_requested_kobo" integer,
	"contact_phone" text NOT NULL,
	"status" "emergency_request_status" DEFAULT 'pending' NOT NULL,
	"decision_note" text,
	"amount_approved_kobo" integer,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "emergency_requests_reference_key" UNIQUE("reference"),
	CONSTRAINT "emergency_requests_reference_upper" CHECK ("emergency_requests"."reference" = upper("emergency_requests"."reference")),
	CONSTRAINT "emergency_requests_contact_phone_format" CHECK ("emergency_requests"."contact_phone" ~ '^\+234[789][01][0-9]{8}$'),
	CONSTRAINT "emergency_requests_details_length" CHECK (char_length("emergency_requests"."details") between 20 and 2000),
	CONSTRAINT "emergency_requests_note_length" CHECK ("emergency_requests"."decision_note" is null or char_length("emergency_requests"."decision_note") between 10 and 1000),
	CONSTRAINT "emergency_requests_amounts" CHECK (("emergency_requests"."amount_requested_kobo" is null or "emergency_requests"."amount_requested_kobo" between 100 and 100000000) and ("emergency_requests"."amount_approved_kobo" is null or "emergency_requests"."amount_approved_kobo" between 100 and 100000000)),
	CONSTRAINT "emergency_requests_decided" CHECK (("emergency_requests"."status" = 'pending' and "emergency_requests"."decision_note" is null and "emergency_requests"."decided_at" is null and "emergency_requests"."amount_approved_kobo" is null) or ("emergency_requests"."status" <> 'pending' and "emergency_requests"."decision_note" is not null and "emergency_requests"."decided_at" is not null)),
	CONSTRAINT "emergency_requests_amount_only_if_approved" CHECK ("emergency_requests"."amount_approved_kobo" is null or "emergency_requests"."status" = 'approved')
);
--> statement-breakpoint
ALTER TABLE "counseling_messages" ADD CONSTRAINT "counseling_messages_thread_id_counseling_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."counseling_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "counseling_messages" ADD CONSTRAINT "counseling_messages_staff_member_id_members_id_fk" FOREIGN KEY ("staff_member_id") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "counseling_threads" ADD CONSTRAINT "counseling_threads_counselor_id_counselors_id_fk" FOREIGN KEY ("counselor_id") REFERENCES "public"."counselors"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emergency_requests" ADD CONSTRAINT "emergency_requests_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emergency_requests" ADD CONSTRAINT "emergency_requests_decided_by_members_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "counseling_messages_thread_created_idx" ON "counseling_messages" USING btree ("thread_id","created_at");--> statement-breakpoint
CREATE INDEX "counseling_messages_staff_idx" ON "counseling_messages" USING btree ("staff_member_id");--> statement-breakpoint
CREATE INDEX "counseling_threads_member_key_idx" ON "counseling_threads" USING btree ("member_key","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "counseling_threads_status_updated_idx" ON "counseling_threads" USING btree ("status","updated_at");--> statement-breakpoint
CREATE INDEX "counseling_threads_counselor_idx" ON "counseling_threads" USING btree ("counselor_id");--> statement-breakpoint
CREATE INDEX "emergency_requests_member_created_idx" ON "emergency_requests" USING btree ("member_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "emergency_requests_status_created_idx" ON "emergency_requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "emergency_requests_decided_by_idx" ON "emergency_requests" USING btree ("decided_by");--> statement-breakpoint
CREATE UNIQUE INDEX "emergency_requests_one_pending_key" ON "emergency_requests" USING btree ("member_id") WHERE "emergency_requests"."status" = 'pending';