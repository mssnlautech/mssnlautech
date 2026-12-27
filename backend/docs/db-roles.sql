-- Least-privilege database roles for MSSN LAUTECH. Read db-roles.md first; it has the runbook.
--
-- Where: the Neon SQL Editor, on the branch you are changing, connected as the project's owner
-- role (neondb_owner), the role that owns every table today.
-- When: after migrations 0000 to 0003 have been applied (the script checks and stops if not).
-- Before running: replace the two REPLACE_WITH_... placeholders below with long random
-- passwords (60+ bits of entropy; a password manager's generator is fine). The script refuses
-- to run with the placeholders still in place. Never commit the edited copy.
--
-- Safe to run again: roles are created only if missing (an existing role keeps its password),
-- and every grant is reset to the exact state below. It runs in one transaction, so a failure
-- part-way leaves the database exactly as it was.
--
-- Neon caveats:
--  * Create these roles with SQL, NOT in the Neon console. Console- and API-created roles are
--    automatically members of neon_superuser and of pg_read_all_data / pg_write_all_data, which
--    would make every restriction below meaningless.
--  * neondb_owner is not a real superuser. On Postgres 16 and later it can only hand objects to
--    a role it may SET ROLE to, so it is made a member of mssn_migrator (section 2). That also
--    keeps neondb_owner as the break-glass role: through that membership it can still alter
--    everything. Do not use it for anything routine.
--  * Privileges and object ownership live in each branch's data. Run this on every branch you
--    use (dev branches first, production last). Branches created from a branch afterwards
--    inherit the result.
--  * The pooled endpoint (PgBouncer, transaction mode) accepts these roles like any other.

BEGIN;

-- ── 0. Preconditions ────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.rate_limits') IS NULL OR to_regclass('public.session') IS NULL THEN
    RAISE EXCEPTION 'Apply migrations 0000-0003 (npm run db:migrate as the current owner) before running this script.';
  END IF;
END $$;

-- ── 1. Roles ────────────────────────────────────────────────────────────────────────────
-- Each password appears exactly once, here.
DO $$
DECLARE
  migrator_password text := 'REPLACE_WITH_MIGRATOR_PASSWORD';
  app_password      text := 'REPLACE_WITH_APP_PASSWORD';
BEGIN
  IF migrator_password LIKE 'REPLACE\_WITH\_%' OR app_password LIKE 'REPLACE\_WITH\_%' THEN
    RAISE EXCEPTION 'Replace both REPLACE_WITH_... password placeholders before running this script.';
  END IF;
  IF length(migrator_password) < 20 OR length(app_password) < 20 OR migrator_password = app_password THEN
    RAISE EXCEPTION 'Use two different passwords of at least 20 random characters.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mssn_migrator') THEN
    EXECUTE format('CREATE ROLE mssn_migrator LOGIN PASSWORD %L', migrator_password);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mssn_app') THEN
    EXECUTE format('CREATE ROLE mssn_app LOGIN PASSWORD %L', app_password);
  END IF;
END $$;

-- LOGIN only. Postgres refuses any ALTER ROLE that names SUPERUSER, REPLICATION or BYPASSRLS
-- (even NOSUPERUSER) unless you are a superuser, and neondb_owner is not ("permission denied to
-- alter role"). A role made with CREATE ROLE starts with none of those powers anyway; the check
-- below proves it instead of assuming it, and stops the script if a pre-existing role has any.
ALTER ROLE mssn_migrator WITH LOGIN;
ALTER ROLE mssn_app WITH LOGIN;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT rolname FROM pg_roles
    WHERE rolname IN ('mssn_migrator', 'mssn_app')
      AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR NOT rolcanlogin)
  LOOP
    RAISE EXCEPTION 'Role % has an attribute it must not have (superuser, createdb, createrole, replication or bypassrls) or cannot log in. Fix it as a superuser, or drop the role and run this again.', r.rolname;
  END LOOP;
END $$;

-- ── 2. Database and schema access ───────────────────────────────────────────────────────
-- Needed on Postgres 16+ for the ownership transfer and the default privileges below.
GRANT mssn_migrator TO CURRENT_USER;

DO $$
BEGIN
  -- Nobody gets in, or makes temporary tables, by default. Any other role that should connect
  -- (say, a read-only reporting role) needs its own GRANT CONNECT after this.
  EXECUTE format('REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM PUBLIC', current_database());
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO mssn_migrator, mssn_app', current_database());
  -- drizzle-kit runs CREATE SCHEMA IF NOT EXISTS drizzle on every migrate, and Postgres checks
  -- the CREATE privilege before it checks whether the schema exists. This lets the migrator
  -- create schemas; it cannot create databases (NOCREATEDB above).
  EXECUTE format('GRANT CREATE ON DATABASE %I TO mssn_migrator', current_database());
END $$;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM mssn_app;
GRANT USAGE, CREATE ON SCHEMA public TO mssn_migrator;
GRANT USAGE ON SCHEMA public TO mssn_app;

-- ── 3. The migrator owns the schema objects ─────────────────────────────────────────────
-- The drizzle schema first: giving a table a new owner requires that owner to have CREATE on the
-- table's schema, so drizzle.__drizzle_migrations cannot move until mssn_migrator owns drizzle
-- ("permission denied for schema drizzle" otherwise).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'drizzle' AND pg_get_userbyid(nspowner) <> 'mssn_migrator') THEN
    ALTER SCHEMA drizzle OWNER TO mssn_migrator;
  END IF;
END $$;

-- Everything the current user owns in public and drizzle moves to mssn_migrator, so later
-- migrations (run as the migrator) can ALTER it. A table's own sequences (serial, identity)
-- move with the table. Objects owned by any other role are left alone and reported.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.oid::regclass AS obj, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('public', 'drizzle') AND c.relkind IN ('r', 'p', 'v', 'm', 'S')
      AND pg_get_userbyid(c.relowner) = current_user
      -- Sequences owned by a column follow their table and cannot be moved on their own.
      AND NOT (c.relkind = 'S' AND EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype IN ('a', 'i')))
  LOOP
    EXECUTE format('ALTER %s %s OWNER TO mssn_migrator',
      CASE r.relkind WHEN 'v' THEN 'VIEW' WHEN 'm' THEN 'MATERIALIZED VIEW' WHEN 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, r.obj);
  END LOOP;

  -- Enum and domain types.
  FOR r IN
    SELECT t.oid::regtype AS obj, t.typtype FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typtype IN ('e', 'd') AND pg_get_userbyid(t.typowner) = current_user
  LOOP
    EXECUTE format('ALTER %s %s OWNER TO mssn_migrator', CASE r.typtype WHEN 'd' THEN 'DOMAIN' ELSE 'TYPE' END, r.obj);
  END LOOP;

  -- Our own functions (the audit_log trigger function). Functions that belong to an extension are skipped.
  FOR r IN
    SELECT p.oid::regprocedure AS obj FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prokind = 'f' AND pg_get_userbyid(p.proowner) = current_user
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
  LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO mssn_migrator', r.obj);
  END LOOP;

  FOR r IN
    SELECT c.oid::regclass AS obj, pg_get_userbyid(c.relowner) AS owner FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('public', 'drizzle') AND c.relkind IN ('r', 'p', 'v', 'm') AND pg_get_userbyid(c.relowner) <> 'mssn_migrator'
  LOOP
    RAISE WARNING '% is owned by %, not mssn_migrator; it was left alone', r.obj, r.owner;
  END LOOP;
END $$;

-- ── 4. What the app may do, per table ───────────────────────────────────────────────────
-- Start from nothing, then grant exactly what src/ needs. Never TRUNCATE, REFERENCES or TRIGGER.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM mssn_app;

-- Baseline for every table, the same as future tables get (section 5): read, add and change rows.
-- Every portal table (dues, dues_sessions, payments, payment_events, events, tickets,
-- gpa_records, hostel_requests, cbt_*, golden_ink_*) gets only this unless listed below.
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO mssn_app;

-- Rows the code deletes:
--   session        sign-out, "sign out everywhere", revoking one session, password change/reset
--   verification   used and expired email-confirmation and reset tokens (Better Auth)
--   rate_limits    a bucket given back after a provider outage, and the two-day cleanup
--   member_roles   revoking a role (routes/admin.ts)
--   cbt_questions  removing a question nobody has answered (routes/cbt-admin.ts); its answer key
--                  goes with it through ON DELETE CASCADE, which runs as the table owner
--   dawrah_exam_questions  replacing or removing Dawrah exam questions before anyone starts (routes/dawrah-exam.ts)
--   dawrah_exam_attempts   resetting one student's Dawrah exam attempt so they can retake it (routes/dawrah-exam.ts)
--   golden_ink_files       an entry without a receipt clears one left by an unfinished try (routes/golden-ink.ts; migration 0019)
--   library_materials      members removing uploads, reviewers taking files down (routes/library.ts; migration 0018)
GRANT DELETE ON public.session, public.verification, public.rate_limits, public.member_roles, public.cbt_questions,
  public.dawrah_exam_questions, public.dawrah_exam_attempts, public.golden_ink_files, public.library_materials TO mssn_app;

-- Reference data: written only by migration 0001 (as the migrator). The app only looks roles up.
REVOKE INSERT, UPDATE ON public.roles FROM mssn_app;

-- Append-only: the app adds and reads audit rows, never changes or removes them. Triggers from
-- migration 0002 also reject UPDATE, DELETE and TRUNCATE for every role; this is the second lock.
REVOKE UPDATE ON public.audit_log FROM mssn_app;

-- Not needed today (every key is a uuid), but kept so a serial or identity column works.
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO mssn_app;

-- Functions: nobody but the owner executes ours. Triggers fire regardless.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS obj FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prokind = 'f'
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', r.obj);
  END LOOP;
END $$;

-- ── 5. Objects created by future migrations ─────────────────────────────────────────────
-- Migrations run as mssn_migrator, so these apply to every table, sequence and function they create.
-- Reset first so a re-run never stacks up old defaults.
ALTER DEFAULT PRIVILEGES FOR ROLE mssn_migrator IN SCHEMA public REVOKE ALL ON TABLES FROM mssn_app;
ALTER DEFAULT PRIVILEGES FOR ROLE mssn_migrator IN SCHEMA public REVOKE ALL ON SEQUENCES FROM mssn_app;

-- New tables: read, add, change. DELETE is never automatic: a migration whose table the code
-- deletes from must GRANT DELETE itself. Append-only or reference tables must REVOKE INSERT
-- and/or UPDATE in the migration that creates them. See db-roles.md, "Future migrations".
ALTER DEFAULT PRIVILEGES FOR ROLE mssn_migrator IN SCHEMA public GRANT SELECT, INSERT, UPDATE ON TABLES TO mssn_app;
ALTER DEFAULT PRIVILEGES FOR ROLE mssn_migrator IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO mssn_app;
-- Postgres lets PUBLIC execute every new function by default; not ours.
ALTER DEFAULT PRIVILEGES FOR ROLE mssn_migrator REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

COMMIT;
