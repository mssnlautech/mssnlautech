CREATE TYPE "public"."gender" AS ENUM('male', 'female');--> statement-breakpoint
CREATE TYPE "public"."level" AS ENUM('100', '200', '300', '400', '500', '600');--> statement-breakpoint
CREATE TYPE "public"."due_status" AS ENUM('unpaid', 'paid', 'waived');--> statement-breakpoint
CREATE TYPE "public"."payment_kind" AS ENUM('dues', 'sadaqah', 'donation');--> statement-breakpoint
CREATE TYPE "public"."payment_provider" AS ENUM('paystack', 'flutterwave');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('pending', 'succeeded', 'failed', 'abandoned', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."ticket_status" AS ENUM('valid', 'checked_in', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."hostel_request_status" AS ENUM('submitted', 'reviewing', 'matched', 'closed');--> statement-breakpoint
CREATE TYPE "public"."cbt_attempt_status" AS ENUM('in_progress', 'submitted', 'expired');--> statement-breakpoint
CREATE TYPE "public"."cbt_kind" AS ENUM('tutorial', 'madrasah');--> statement-breakpoint
CREATE TYPE "public"."cbt_question_type" AS ENUM('mcq', 'short');--> statement-breakpoint
CREATE TYPE "public"."cbt_submit_reason" AS ENUM('manual', 'time', 'tabs');--> statement-breakpoint
CREATE TYPE "public"."golden_ink_certificate_status" AS ENUM('participant', 'first_place', 'second_place', 'third_place');--> statement-breakpoint
CREATE TYPE "public"."golden_ink_file_kind" AS ENUM('essay', 'first_draft');--> statement-breakpoint
CREATE TYPE "public"."golden_ink_submission_status" AS ENUM('pending_upload', 'received', 'rejected', 'reviewed');--> statement-breakpoint
CREATE TABLE "members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"full_name" text NOT NULL,
	"matric_number" text NOT NULL,
	"faculty" text NOT NULL,
	"department" text NOT NULL,
	"level" "level" NOT NULL,
	"gender" "gender" NOT NULL,
	"residential_area" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "members_matric_number_format" CHECK ("members"."matric_number" ~ '^20[0-9]{8}$'),
	CONSTRAINT "members_full_name_length" CHECK (char_length("members"."full_name") between 3 and 120),
	CONSTRAINT "members_department_length" CHECK (char_length("members"."department") between 2 and 100),
	CONSTRAINT "members_faculty_length" CHECK (char_length("members"."faculty") between 2 and 100),
	CONSTRAINT "members_residential_area_length" CHECK (char_length("members"."residential_area") between 2 and 60)
);
--> statement-breakpoint
CREATE TABLE "member_roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"granted_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_roles_member_role_key" UNIQUE("member_id","role_id")
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roles_key_key" UNIQUE("key"),
	CONSTRAINT "roles_key_format" CHECK ("roles"."key" ~ '^[a-z][a-z_]{1,39}$')
);
--> statement-breakpoint
CREATE TABLE "dues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"session" text NOT NULL,
	"amount_kobo" integer NOT NULL,
	"status" "due_status" DEFAULT 'unpaid' NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dues_member_session_key" UNIQUE("member_id","session"),
	CONSTRAINT "dues_session_format" CHECK ("dues"."session" ~ '^[0-9]{4}/[0-9]{4}$'),
	CONSTRAINT "dues_amount_positive" CHECK ("dues"."amount_kobo" > 0),
	CONSTRAINT "dues_paid_has_date" CHECK ("dues"."status" <> 'paid' or "dues"."paid_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "payment_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" "payment_provider" NOT NULL,
	"event_id" text NOT NULL,
	"event_type" text NOT NULL,
	"payment_id" uuid,
	"payload" jsonb NOT NULL,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_events_provider_event_key" UNIQUE("provider","event_id"),
	CONSTRAINT "payment_events_payload_size" CHECK (pg_column_size("payment_events"."payload") <= 65536)
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid,
	"dues_id" uuid,
	"kind" "payment_kind" NOT NULL,
	"description" text NOT NULL,
	"amount_kobo" integer NOT NULL,
	"provider" "payment_provider" NOT NULL,
	"provider_reference" text NOT NULL,
	"status" "payment_status" DEFAULT 'pending' NOT NULL,
	"paid_at" timestamp with time zone,
	"receipt_reference" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_provider_reference_key" UNIQUE("provider","provider_reference"),
	CONSTRAINT "payments_receipt_reference_key" UNIQUE("receipt_reference"),
	CONSTRAINT "payments_amount_positive" CHECK ("payments"."amount_kobo" > 0),
	CONSTRAINT "payments_description_length" CHECK (char_length("payments"."description") between 1 and 200),
	CONSTRAINT "payments_reference_length" CHECK (char_length("payments"."provider_reference") between 8 and 100),
	CONSTRAINT "payments_receipt_upper" CHECK ("payments"."receipt_reference" is null or "payments"."receipt_reference" = upper("payments"."receipt_reference")),
	CONSTRAINT "payments_succeeded_complete" CHECK ("payments"."status" <> 'succeeded' or ("payments"."paid_at" is not null and "payments"."receipt_reference" is not null))
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"venue" text NOT NULL,
	"capacity" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "events_slug_key" UNIQUE("slug"),
	CONSTRAINT "events_slug_format" CHECK ("events"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "events_capacity_positive" CHECK ("events"."capacity" is null or "events"."capacity" > 0)
);
--> statement-breakpoint
CREATE TABLE "tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text DEFAULT 'T-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)) NOT NULL,
	"member_id" uuid NOT NULL,
	"event_slug" text NOT NULL,
	"status" "ticket_status" DEFAULT 'valid' NOT NULL,
	"checked_in_at" timestamp with time zone,
	"checked_in_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tickets_code_key" UNIQUE("code"),
	CONSTRAINT "tickets_member_event_key" UNIQUE("member_id","event_slug"),
	CONSTRAINT "tickets_code_format" CHECK ("tickets"."code" = upper("tickets"."code") and char_length("tickets"."code") >= 12),
	CONSTRAINT "tickets_checked_in_has_date" CHECK ("tickets"."status" <> 'checked_in' or "tickets"."checked_in_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "gpa_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"cgpa" numeric(3, 2) NOT NULL,
	"target" numeric(3, 2) NOT NULL,
	"scale" smallint DEFAULT 5 NOT NULL,
	"units_completed" integer DEFAULT 0 NOT NULL,
	"planner" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gpa_records_member_key" UNIQUE("member_id"),
	CONSTRAINT "gpa_records_cgpa_range" CHECK ("gpa_records"."cgpa" between 0 and "gpa_records"."scale"),
	CONSTRAINT "gpa_records_target_range" CHECK ("gpa_records"."target" between 0 and "gpa_records"."scale"),
	CONSTRAINT "gpa_records_scale_range" CHECK ("gpa_records"."scale" between 1 and 10),
	CONSTRAINT "gpa_records_units_range" CHECK ("gpa_records"."units_completed" between 0 and 400),
	CONSTRAINT "gpa_records_planner_size" CHECK ("gpa_records"."planner" is null or pg_column_size("gpa_records"."planner") <= 20000)
);
--> statement-breakpoint
CREATE TABLE "hostel_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text DEFAULT 'HR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)) NOT NULL,
	"member_id" uuid NOT NULL,
	"preferred_area" text NOT NULL,
	"room_type" text NOT NULL,
	"budget_label" text NOT NULL,
	"notes" text,
	"status" "hostel_request_status" DEFAULT 'submitted' NOT NULL,
	"match_hostel_name" text,
	"match_area" text,
	"match_contact" text,
	"matched_by" uuid,
	"matched_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hostel_requests_reference_key" UNIQUE("reference"),
	CONSTRAINT "hostel_requests_reference_upper" CHECK ("hostel_requests"."reference" = upper("hostel_requests"."reference")),
	CONSTRAINT "hostel_requests_text_length" CHECK (char_length("hostel_requests"."preferred_area") between 1 and 100 and char_length("hostel_requests"."room_type") between 1 and 100 and char_length("hostel_requests"."budget_label") between 1 and 100),
	CONSTRAINT "hostel_requests_notes_length" CHECK ("hostel_requests"."notes" is null or char_length("hostel_requests"."notes") <= 1000),
	CONSTRAINT "hostel_requests_matched_has_match" CHECK ("hostel_requests"."status" <> 'matched' or ("hostel_requests"."match_hostel_name" is not null and "hostel_requests"."match_area" is not null and "hostel_requests"."match_contact" is not null and "hostel_requests"."matched_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "cbt_answer_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"question_id" uuid NOT NULL,
	"accepted_answers" text[] NOT NULL,
	"explanation" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cbt_answer_keys_question_key" UNIQUE("question_id"),
	CONSTRAINT "cbt_answer_keys_has_answer" CHECK (cardinality("cbt_answer_keys"."accepted_answers") between 1 and 20)
);
--> statement-breakpoint
CREATE TABLE "cbt_attempt_answers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"attempt_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"answer" text,
	"is_correct" boolean,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cbt_attempt_answers_attempt_question_key" UNIQUE("attempt_id","question_id"),
	CONSTRAINT "cbt_attempt_answers_attempt_position_key" UNIQUE("attempt_id","position"),
	CONSTRAINT "cbt_attempt_answers_answer_length" CHECK ("cbt_attempt_answers"."answer" is null or char_length("cbt_attempt_answers"."answer") <= 200)
);
--> statement-breakpoint
CREATE TABLE "cbt_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"test_id" uuid NOT NULL,
	"single_attempt" boolean NOT NULL,
	"status" "cbt_attempt_status" DEFAULT 'in_progress' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"submitted_at" timestamp with time zone,
	"submit_reason" "cbt_submit_reason",
	"score_correct" integer,
	"score_total" integer,
	"tab_switches" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cbt_attempts_expiry_after_start" CHECK ("cbt_attempts"."expires_at" > "cbt_attempts"."started_at"),
	CONSTRAINT "cbt_attempts_tab_switches_range" CHECK ("cbt_attempts"."tab_switches" between 0 and 1000),
	CONSTRAINT "cbt_attempts_submitted_complete" CHECK ("cbt_attempts"."status" <> 'submitted' or ("cbt_attempts"."submitted_at" is not null and "cbt_attempts"."score_correct" is not null and "cbt_attempts"."score_total" is not null)),
	CONSTRAINT "cbt_attempts_score_range" CHECK ("cbt_attempts"."score_correct" is null or ("cbt_attempts"."score_correct" >= 0 and "cbt_attempts"."score_correct" <= "cbt_attempts"."score_total"))
);
--> statement-breakpoint
CREATE TABLE "cbt_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"test_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"type" "cbt_question_type" NOT NULL,
	"prompt" text NOT NULL,
	"options" jsonb,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cbt_questions_mcq_has_options" CHECK ("cbt_questions"."type" <> 'mcq' or "cbt_questions"."options" is not null),
	CONSTRAINT "cbt_questions_prompt_length" CHECK (char_length("cbt_questions"."prompt") between 1 and 2000),
	CONSTRAINT "cbt_questions_options_size" CHECK ("cbt_questions"."options" is null or pg_column_size("cbt_questions"."options") <= 8000)
);
--> statement-breakpoint
CREATE TABLE "cbt_tests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"kind" "cbt_kind" NOT NULL,
	"title" text NOT NULL,
	"course_code" text,
	"description" text NOT NULL,
	"opens_at" timestamp with time zone,
	"closes_at" timestamp with time zone,
	"duration_minutes" integer NOT NULL,
	"question_count" integer NOT NULL,
	"single_attempt" boolean DEFAULT false NOT NULL,
	"is_published" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cbt_tests_slug_key" UNIQUE("slug"),
	CONSTRAINT "cbt_tests_id_single_attempt_key" UNIQUE("id","single_attempt"),
	CONSTRAINT "cbt_tests_slug_format" CHECK ("cbt_tests"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "cbt_tests_duration_range" CHECK ("cbt_tests"."duration_minutes" between 1 and 600),
	CONSTRAINT "cbt_tests_question_count_range" CHECK ("cbt_tests"."question_count" between 1 and 200),
	CONSTRAINT "cbt_tests_window" CHECK ("cbt_tests"."closes_at" is null or "cbt_tests"."opens_at" is null or "cbt_tests"."closes_at" > "cbt_tests"."opens_at")
);
--> statement-breakpoint
CREATE TABLE "golden_ink_certificates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"verification_code" text DEFAULT 'GI-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)) NOT NULL,
	"submission_id" uuid,
	"name" text NOT NULL,
	"status" "golden_ink_certificate_status" DEFAULT 'participant' NOT NULL,
	"issued_on" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "golden_ink_certificates_code_key" UNIQUE("verification_code"),
	CONSTRAINT "golden_ink_certificates_submission_key" UNIQUE("submission_id"),
	CONSTRAINT "golden_ink_certificates_code_format" CHECK ("golden_ink_certificates"."verification_code" = upper("golden_ink_certificates"."verification_code") and char_length("golden_ink_certificates"."verification_code") >= 12),
	CONSTRAINT "golden_ink_certificates_name_length" CHECK (char_length("golden_ink_certificates"."name") between 2 and 120)
);
--> statement-breakpoint
CREATE TABLE "golden_ink_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"kind" "golden_ink_file_kind" NOT NULL,
	"object_key" text NOT NULL,
	"original_filename" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"content_type" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "golden_ink_files_submission_kind_key" UNIQUE("submission_id","kind"),
	CONSTRAINT "golden_ink_files_object_key_key" UNIQUE("object_key"),
	CONSTRAINT "golden_ink_files_size_range" CHECK ("golden_ink_files"."size_bytes" between 1 and 26214400),
	CONSTRAINT "golden_ink_files_filename_length" CHECK (char_length("golden_ink_files"."original_filename") between 1 and 255),
	CONSTRAINT "golden_ink_files_object_key_length" CHECK (char_length("golden_ink_files"."object_key") between 1 and 512),
	CONSTRAINT "golden_ink_files_content_type_length" CHECK (char_length("golden_ink_files"."content_type") between 1 and 127)
);
--> statement-breakpoint
CREATE TABLE "golden_ink_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"title" text NOT NULL,
	"status" "golden_ink_submission_status" DEFAULT 'pending_upload' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "golden_ink_submissions_email_key" UNIQUE("email"),
	CONSTRAINT "golden_ink_submissions_email_format" CHECK ("golden_ink_submissions"."email" = lower("golden_ink_submissions"."email") and "golden_ink_submissions"."email" ~ '^[^[:space:]@]+@[^[:space:]@]+$' and char_length("golden_ink_submissions"."email") <= 254),
	CONSTRAINT "golden_ink_submissions_name_length" CHECK (char_length("golden_ink_submissions"."name") between 2 and 120),
	CONSTRAINT "golden_ink_submissions_title_length" CHECK (char_length("golden_ink_submissions"."title") between 1 and 200)
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_member_id" uuid,
	"action" text NOT NULL,
	"target_type" text,
	"target_id" text,
	"ip_hash" text,
	"detail" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "member_roles" ADD CONSTRAINT "member_roles_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_roles" ADD CONSTRAINT "member_roles_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_roles" ADD CONSTRAINT "member_roles_granted_by_members_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dues" ADD CONSTRAINT "dues_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_events" ADD CONSTRAINT "payment_events_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_dues_id_dues_id_fk" FOREIGN KEY ("dues_id") REFERENCES "public"."dues"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_event_slug_events_slug_fk" FOREIGN KEY ("event_slug") REFERENCES "public"."events"("slug") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_checked_in_by_members_id_fk" FOREIGN KEY ("checked_in_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gpa_records" ADD CONSTRAINT "gpa_records_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hostel_requests" ADD CONSTRAINT "hostel_requests_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hostel_requests" ADD CONSTRAINT "hostel_requests_matched_by_members_id_fk" FOREIGN KEY ("matched_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cbt_answer_keys" ADD CONSTRAINT "cbt_answer_keys_question_id_cbt_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."cbt_questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cbt_attempt_answers" ADD CONSTRAINT "cbt_attempt_answers_attempt_id_cbt_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."cbt_attempts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cbt_attempt_answers" ADD CONSTRAINT "cbt_attempt_answers_question_id_cbt_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."cbt_questions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cbt_attempts" ADD CONSTRAINT "cbt_attempts_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cbt_attempts" ADD CONSTRAINT "cbt_attempts_test_single_attempt_fk" FOREIGN KEY ("test_id","single_attempt") REFERENCES "public"."cbt_tests"("id","single_attempt") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "cbt_questions" ADD CONSTRAINT "cbt_questions_test_id_cbt_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."cbt_tests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "golden_ink_certificates" ADD CONSTRAINT "golden_ink_certificates_submission_id_golden_ink_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."golden_ink_submissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "golden_ink_files" ADD CONSTRAINT "golden_ink_files_submission_id_golden_ink_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."golden_ink_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "members_user_id_key" ON "members" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "members_matric_number_key" ON "members" USING btree ("matric_number");--> statement-breakpoint
CREATE INDEX "member_roles_role_id_idx" ON "member_roles" USING btree ("role_id");--> statement-breakpoint
CREATE INDEX "member_roles_granted_by_idx" ON "member_roles" USING btree ("granted_by");--> statement-breakpoint
CREATE INDEX "payment_events_payment_id_idx" ON "payment_events" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "payments_member_created_idx" ON "payments" USING btree ("member_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "payments_dues_id_idx" ON "payments" USING btree ("dues_id");--> statement-breakpoint
CREATE INDEX "events_starts_at_idx" ON "events" USING btree ("starts_at");--> statement-breakpoint
CREATE INDEX "tickets_event_slug_idx" ON "tickets" USING btree ("event_slug");--> statement-breakpoint
CREATE INDEX "tickets_checked_in_by_idx" ON "tickets" USING btree ("checked_in_by");--> statement-breakpoint
CREATE INDEX "hostel_requests_member_created_idx" ON "hostel_requests" USING btree ("member_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "hostel_requests_status_created_idx" ON "hostel_requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "hostel_requests_matched_by_idx" ON "hostel_requests" USING btree ("matched_by");--> statement-breakpoint
CREATE INDEX "cbt_attempt_answers_question_id_idx" ON "cbt_attempt_answers" USING btree ("question_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cbt_attempts_single_per_member_key" ON "cbt_attempts" USING btree ("member_id","test_id") WHERE "cbt_attempts"."single_attempt";--> statement-breakpoint
CREATE UNIQUE INDEX "cbt_attempts_one_open_key" ON "cbt_attempts" USING btree ("member_id","test_id") WHERE "cbt_attempts"."status" = 'in_progress';--> statement-breakpoint
CREATE INDEX "cbt_attempts_member_started_idx" ON "cbt_attempts" USING btree ("member_id","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "cbt_attempts_test_id_idx" ON "cbt_attempts" USING btree ("test_id");--> statement-breakpoint
CREATE INDEX "cbt_questions_test_position_idx" ON "cbt_questions" USING btree ("test_id","position");--> statement-breakpoint
CREATE INDEX "cbt_tests_opens_at_idx" ON "cbt_tests" USING btree ("opens_at");--> statement-breakpoint
CREATE INDEX "golden_ink_submissions_status_idx" ON "golden_ink_submissions" USING btree ("status");--> statement-breakpoint
CREATE INDEX "audit_log_created_idx" ON "audit_log" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_log_actor_created_idx" ON "audit_log" USING btree ("actor_member_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_log_target_idx" ON "audit_log" USING btree ("target_type","target_id");