-- The admin dashboard's offices (PRD §5.1), named after the real executive offices.
-- Adds the three roles the dashboard needs and refreshes the descriptions of the first four.
-- Safe to re-run.
INSERT INTO "roles" ("key", "name", "description") VALUES
	('pro', 'PRO', 'MSSN Press articles, events, ticket check-in and the media library.'),
	('general_secretary', 'General Secretary', 'Official documents and the alumni directory.'),
	('financial_secretary', 'Financial Secretary', 'Read-only view of dues, payments, the e-store and donations.')
ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
UPDATE "roles" SET "name" = 'Super admin (ICT / Media Chairman)', "description" = 'Full access: users and roles, member verification, system settings and the audit log.' WHERE "key" = 'super_admin';
--> statement-breakpoint
UPDATE "roles" SET "description" = 'Tutorial CBT: question banks, mock exams and results.' WHERE "key" = 'director_of_studies';
--> statement-breakpoint
UPDATE "roles" SET "description" = 'Madrasah CBT, placements and student progress.' WHERE "key" = 'madrasah_coordinator';
--> statement-breakpoint
UPDATE "roles" SET "description" = 'Hostel matching, emergency assistance and counseling.' WHERE "key" = 'welfare';
