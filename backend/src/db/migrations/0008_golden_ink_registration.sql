CREATE TYPE "public"."golden_ink_category" AS ENUM('freshers', 'main');--> statement-breakpoint
ALTER TABLE "golden_ink_submissions" ADD COLUMN "matric_number" text NOT NULL;--> statement-breakpoint
ALTER TABLE "golden_ink_submissions" ADD COLUMN "category" "golden_ink_category" NOT NULL;--> statement-breakpoint
ALTER TABLE "golden_ink_submissions" ADD COLUMN "question" smallint NOT NULL;--> statement-breakpoint
ALTER TABLE "golden_ink_submissions" ADD COLUMN "originality_confirmed_at" timestamp with time zone NOT NULL;--> statement-breakpoint
ALTER TABLE "golden_ink_submissions" ADD CONSTRAINT "golden_ink_submissions_matric_key" UNIQUE("matric_number");--> statement-breakpoint
ALTER TABLE "golden_ink_submissions" ADD CONSTRAINT "golden_ink_submissions_matric_format" CHECK ("golden_ink_submissions"."matric_number" ~ '^[A-Z0-9/-]{6,20}$');--> statement-breakpoint
ALTER TABLE "golden_ink_submissions" ADD CONSTRAINT "golden_ink_submissions_question_range" CHECK ("golden_ink_submissions"."question" between 1 and 3);