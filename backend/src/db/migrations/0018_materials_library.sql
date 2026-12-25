CREATE TYPE "public"."library_material_type" AS ENUM('notes', 'slides', 'past_question', 'assignment');--> statement-breakpoint
CREATE TYPE "public"."library_semester" AS ENUM('first', 'second');--> statement-breakpoint
CREATE TYPE "public"."library_status" AS ENUM('uploading', 'pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TABLE "library_downloads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"material_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "library_downloads_member_material_key" UNIQUE("member_id","material_id")
);
--> statement-breakpoint
CREATE TABLE "library_materials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"uploader_id" uuid,
	"uploader_name" text NOT NULL,
	"title" text NOT NULL,
	"course_code" text NOT NULL,
	"course_title" text NOT NULL,
	"level" "level",
	"type" "library_material_type" NOT NULL,
	"session" text,
	"semester" "library_semester",
	"description" text,
	"object_key" text NOT NULL,
	"original_filename" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"sha256" text,
	"status" "library_status" DEFAULT 'uploading' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"rejection_reason" text,
	"downloads_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "library_materials_title_length" CHECK (char_length("library_materials"."title") between 3 and 120),
	CONSTRAINT "library_materials_course_code_format" CHECK ("library_materials"."course_code" ~ '^[A-Z]{3,4} [0-9]{3}[A-Z]?$'),
	CONSTRAINT "library_materials_course_title_length" CHECK (char_length("library_materials"."course_title") between 3 and 120),
	CONSTRAINT "library_materials_session_format" CHECK ("library_materials"."session" is null or "library_materials"."session" ~ '^20[0-9]{2}/20[0-9]{2}$'),
	CONSTRAINT "library_materials_description_length" CHECK ("library_materials"."description" is null or char_length("library_materials"."description") <= 500),
	CONSTRAINT "library_materials_size" CHECK ("library_materials"."size_bytes" between 1 and 26214400),
	CONSTRAINT "library_materials_rejection_reason" CHECK (("library_materials"."status" = 'rejected') = ("library_materials"."rejection_reason" is not null)),
	CONSTRAINT "library_materials_downloads_count" CHECK ("library_materials"."downloads_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "library_downloads" ADD CONSTRAINT "library_downloads_material_id_library_materials_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."library_materials"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_downloads" ADD CONSTRAINT "library_downloads_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_materials" ADD CONSTRAINT "library_materials_uploader_id_members_id_fk" FOREIGN KEY ("uploader_id") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_materials" ADD CONSTRAINT "library_materials_reviewed_by_members_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "library_downloads_material_idx" ON "library_downloads" USING btree ("material_id");--> statement-breakpoint
CREATE UNIQUE INDEX "library_materials_object_key_key" ON "library_materials" USING btree ("object_key");--> statement-breakpoint
CREATE INDEX "library_materials_status_course_idx" ON "library_materials" USING btree ("status","course_code");--> statement-breakpoint
CREATE INDEX "library_materials_uploader_idx" ON "library_materials" USING btree ("uploader_id");--> statement-breakpoint
CREATE INDEX "library_materials_course_hash_idx" ON "library_materials" USING btree ("course_code","sha256");--> statement-breakpoint
-- Uploaders delete their own materials and reviewers take files down. Download rows go with
-- their material through ON DELETE CASCADE (runs as the table owner), so they need no grant.
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mssn_app') THEN
		GRANT DELETE ON public.library_materials TO mssn_app;
	END IF;
END $$;--> statement-breakpoint
INSERT INTO "roles" ("key", "name", "description")
VALUES ('library_reviewer', 'Library Reviewer', 'Academic directorate: approves or rejects materials shared to the library.')
ON CONFLICT ("key") DO NOTHING;
