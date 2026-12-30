-- Every registered attendee now gets a certificate: one day attended is enough (was 2 of the 3).
-- Issue or re-activate a certificate for everyone with at least one day, the same way the app does
-- when attendance changes. While the exam is required for certificates, anyone who has not passed
-- it is still held back, as in the app. Existing certificates keep their verification code and
-- first issue date.
INSERT INTO "dawrah_certificates" ("attendee_id", "official_name", "attended_days", "total_days", "issued_on", "is_active")
SELECT a."id", a."official_name", count(d."id")::smallint, 3, current_date, true
FROM "dawrah_attendees" a
JOIN "dawrah_attendance" d ON d."attendee_id" = a."id" AND d."present" = true
WHERE NOT EXISTS (SELECT 1 FROM "dawrah_exam" e WHERE e."required_for_certificate")
   OR EXISTS (SELECT 1 FROM "dawrah_exam_attempts" t WHERE t."attendee_id" = a."id" AND t."passed")
GROUP BY a."id", a."official_name"
HAVING count(d."id") >= 1
ON CONFLICT ("attendee_id") DO UPDATE SET
  "official_name" = excluded."official_name",
  "attended_days" = excluded."attended_days",
  "total_days" = excluded."total_days",
  "is_active" = true,
  "updated_at" = now();
