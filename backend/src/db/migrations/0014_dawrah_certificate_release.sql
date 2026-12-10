CREATE TABLE "dawrah_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"certificates_released_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dawrah_settings_single_row" CHECK ("dawrah_settings"."id" = 1)
);
--> statement-breakpoint
-- Certificates start hidden from attendees until organisers release them after the final day.
-- (drizzle-kit also generated statements already applied by 0012 and earlier hand-written
-- migrations, because their snapshots lagged; they are left out. This migration's snapshot
-- matches the schema again.)
INSERT INTO "dawrah_settings" ("id", "certificates_released_at") VALUES (1, NULL) ON CONFLICT ("id") DO NOTHING;
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mssn_app') THEN
		GRANT SELECT, INSERT, UPDATE ON public.dawrah_settings TO mssn_app;
	END IF;
END
$$;
