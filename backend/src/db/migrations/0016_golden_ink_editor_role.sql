INSERT INTO "roles" ("key", "name", "description")
VALUES ('golden_ink_editor', 'Golden Ink Editor-in-Chief', 'Views and downloads Golden Ink essay submissions.')
ON CONFLICT ("key") DO NOTHING;
