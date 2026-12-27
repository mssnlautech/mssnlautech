-- Three staff roles for running the member portal before it opens to everyone. Data only: role
-- keys live in routes/admin.ts ROLE_KEYS, and granting one needs its row here.
--  * portal_tester: may use the member portal while it is still closed to the public.
--  * cbt_editor: sets CBT practice tests alongside the Director of Studies.
--  * ticket_checker: checks tickets in at the door, without editing events.
INSERT INTO "roles" ("key", "name", "description")
VALUES
	('portal_tester', 'Portal Tester', 'Uses the member portal before it opens to everyone.'),
	('cbt_editor', 'CBT Editor', 'Academic directorate: sets CBT practice tests and their questions.'),
	('ticket_checker', 'Ticket Checker', 'Checks event tickets in at the door. Cannot edit events.')
ON CONFLICT ("key") DO NOTHING;
