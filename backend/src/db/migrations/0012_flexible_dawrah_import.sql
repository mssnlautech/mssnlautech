ALTER TABLE "dawrah_attendees" ALTER COLUMN "phone_number" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "dawrah_attendees" DROP CONSTRAINT "dawrah_attendees_email_format";
--> statement-breakpoint
ALTER TABLE "dawrah_attendees" ADD CONSTRAINT "dawrah_attendees_email_key_format" CHECK ("email" = lower("email") and "email" !~ '[[:space:]]' and char_length("email") between 1 and 254);
--> statement-breakpoint
ALTER TABLE "dawrah_attendees" DROP CONSTRAINT "dawrah_attendees_phone_format";
--> statement-breakpoint
ALTER TABLE "dawrah_attendees" ADD CONSTRAINT "dawrah_attendees_phone_format" CHECK ("phone_number" is null or "phone_number" ~ '^\+[1-9][0-9]{7,14}$');
