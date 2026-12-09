-- Certificates now unlock at 2 of the 3 days (was 75%, which meant all 3).
-- Issue or re-activate a certificate for everyone already at 2 or more days,
-- the same way the app does when attendance changes. Existing certificates keep
-- their verification code and first issue date.
INSERT INTO "dawrah_certificates" ("attendee_id", "official_name", "attended_days", "total_days", "issued_on", "is_active")
SELECT a."id", a."official_name", count(d."id")::smallint, 3, current_date, true
FROM "dawrah_attendees" a
JOIN "dawrah_attendance" d ON d."attendee_id" = a."id" AND d."present" = true
GROUP BY a."id", a."official_name"
HAVING count(d."id") >= 2
ON CONFLICT ("attendee_id") DO UPDATE SET
  "official_name" = excluded."official_name",
  "attended_days" = excluded."attended_days",
  "total_days" = excluded."total_days",
  "is_active" = true,
  "updated_at" = now();
