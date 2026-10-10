-- Least-privilege database roles for MSSN LAUTECH. See db-roles.md for the steps around this file.
--
-- Run in the Neon SQL Editor, on the branch you are changing, connected as the project's owner
-- role (neondb_owner). Replace the two REPLACE_WITH_... placeholders with long random passwords
-- first (60+ bits of entropy; a password manager's generator is fine). Do not commit them.
--
-- Create these roles with SQL, NOT in the Neon console: console/API-created roles are
-- automatically members of neon_superuser and pg_read_all_data / pg_write_all_data, which would
-- make every restriction below meaningless.

-- ── 1. Roles ────────────────────────────────────────────────────────────────────────────
CREATE ROLE mssn_migrator WITH LOGIN PASSWORD 'REPLACE_WITH_MIGRATOR_PASSWORD';
CREATE ROLE mssn_app      WITH LOGIN PASSWORD 'REPLACE_WITH_APP_PASSWORD';

DO $$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO mssn_migrator, mssn_app', current_database());
END $$;

-- ── 2. The migrator owns the schema ─────────────────────────────────────────────────────
GRANT USAGE, CREATE ON SCHEMA public TO mssn_migrator;

-- Hand every existing object to the migrator so it can ALTER them in later migrations.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I OWNER TO mssn_migrator', r.tablename);
  END LOOP;

  FOR r IN
    SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typtype = 'e'
  LOOP
    EXECUTE format('ALTER TYPE public.%I OWNER TO mssn_migrator', r.typname);
  END LOOP;

  -- Our own functions (the audit_log trigger function). Extension-owned functions are skipped.
  FOR r IN
    SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prokind = 'f'
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
  LOOP
    EXECUTE format('ALTER FUNCTION public.%I(%s) OWNER TO mssn_migrator', r.proname, r.args);
  END LOOP;
END $$;

-- drizzle-kit keeps its bookkeeping in its own schema.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'drizzle') THEN
    ALTER SCHEMA drizzle OWNER TO mssn_migrator;
    ALTER TABLE drizzle.__drizzle_migrations OWNER TO mssn_migrator;
  END IF;
END $$;

-- ── 3. The app can read and write rows, nothing else ────────────────────────────────────
GRANT USAGE ON SCHEMA public TO mssn_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO mssn_app;

-- The audit log is append-only for the app: it may add and read rows, never change or remove them.
-- (A trigger also rejects UPDATE/DELETE/TRUNCATE for every role; this is the second lock.)
REVOKE UPDATE, DELETE, TRUNCATE ON public.audit_log FROM mssn_app;

-- Tables created by future migrations get the same row-level access automatically.
-- A future table that must be append-only needs its own REVOKE in the migration that creates it.
ALTER DEFAULT PRIVILEGES FOR ROLE mssn_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO mssn_app;

-- No DDL for the app: it cannot create tables, types or functions, and PUBLIC cannot either.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM mssn_app;
