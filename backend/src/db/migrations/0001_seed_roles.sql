-- Reference data the app needs in every environment. Safe to re-run.
INSERT INTO "roles" ("key", "name", "description") VALUES
	('director_of_studies', 'Director of Studies', 'Runs tutorials and manages CBT question banks.'),
	('madrasah_coordinator', 'Madrasah Coordinator', 'Manages Madrasah tests and their question banks.'),
	('welfare', 'Welfare', 'Handles hostel requests and matches members to hostels.'),
	('super_admin', 'Super admin', 'Full access, including granting and revoking roles.')
ON CONFLICT ("key") DO NOTHING;
