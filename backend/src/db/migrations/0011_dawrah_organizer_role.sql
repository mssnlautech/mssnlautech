INSERT INTO "roles" ("key", "name", "description")
VALUES ('dawrah_organizer', 'Dawrah Organizer', 'Manages Dawrah attendance and certificates.')
ON CONFLICT ("key") DO NOTHING;
