CREATE TABLE "dawrah_exam" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"title" text NOT NULL,
	"duration_minutes" smallint NOT NULL,
	"pass_percent" smallint NOT NULL,
	"exam_code" text,
	"is_open" boolean DEFAULT false NOT NULL,
	"answers_released" boolean DEFAULT false NOT NULL,
	"required_for_certificate" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dawrah_exam_single_row" CHECK ("dawrah_exam"."id" = 1),
	CONSTRAINT "dawrah_exam_title_length" CHECK (char_length("dawrah_exam"."title") between 2 and 120),
	CONSTRAINT "dawrah_exam_duration_range" CHECK ("dawrah_exam"."duration_minutes" between 1 and 300),
	CONSTRAINT "dawrah_exam_pass_range" CHECK ("dawrah_exam"."pass_percent" between 0 and 100),
	CONSTRAINT "dawrah_exam_code_format" CHECK ("dawrah_exam"."exam_code" is null or "dawrah_exam"."exam_code" ~ '^[A-Z0-9-]{4,32}$')
);
--> statement-breakpoint
CREATE TABLE "dawrah_exam_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"attendee_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"question_order" uuid[] NOT NULL,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"deadline_at" timestamp with time zone NOT NULL,
	"submitted_at" timestamp with time zone,
	"score" smallint,
	"total" smallint,
	"passed" boolean,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dawrah_exam_attempts_attendee_key" UNIQUE("attendee_id"),
	CONSTRAINT "dawrah_exam_attempts_deadline_after_start" CHECK ("dawrah_exam_attempts"."deadline_at" > "dawrah_exam_attempts"."started_at"),
	CONSTRAINT "dawrah_exam_attempts_submitted_complete" CHECK ("dawrah_exam_attempts"."submitted_at" is null or ("dawrah_exam_attempts"."score" is not null and "dawrah_exam_attempts"."total" is not null and "dawrah_exam_attempts"."passed" is not null))
);
--> statement-breakpoint
CREATE TABLE "dawrah_exam_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"position" smallint NOT NULL,
	"prompt" text NOT NULL,
	"options" text[] NOT NULL,
	"correct_index" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dawrah_exam_questions_position_key" UNIQUE("position"),
	CONSTRAINT "dawrah_exam_questions_prompt_length" CHECK (char_length("dawrah_exam_questions"."prompt") between 1 and 2000),
	CONSTRAINT "dawrah_exam_questions_options_count" CHECK (cardinality("dawrah_exam_questions"."options") between 2 and 5),
	CONSTRAINT "dawrah_exam_questions_correct_range" CHECK ("dawrah_exam_questions"."correct_index" >= 0 and "dawrah_exam_questions"."correct_index" < cardinality("dawrah_exam_questions"."options"))
);
--> statement-breakpoint
ALTER TABLE "dawrah_exam_attempts" ADD CONSTRAINT "dawrah_exam_attempts_attendee_id_dawrah_attendees_id_fk" FOREIGN KEY ("attendee_id") REFERENCES "public"."dawrah_attendees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- DELETE on questions (replacing the set) and attempts (letting one student retake).
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mssn_app') THEN
		GRANT SELECT, INSERT, UPDATE ON public.dawrah_exam TO mssn_app;
		GRANT SELECT, INSERT, UPDATE, DELETE ON public.dawrah_exam_questions, public.dawrah_exam_attempts TO mssn_app;
	END IF;
END
$$;
