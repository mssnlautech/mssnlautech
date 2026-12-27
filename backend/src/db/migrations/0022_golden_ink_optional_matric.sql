-- Freshers may enter Golden Ink without a matric number: many have none yet, and their
-- acceptance fee receipt shows they are students. The unique key still stops two entries with the
-- same number (Postgres lets any number of rows hold NULL), and the format check passes NULL.
ALTER TABLE "golden_ink_submissions" ALTER COLUMN "matric_number" DROP NOT NULL;