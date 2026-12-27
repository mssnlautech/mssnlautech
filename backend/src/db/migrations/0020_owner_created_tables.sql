-- Render's pre-deploy migrations have been connecting as neondb_owner, not mssn_migrator. Tables
-- created that way (the Dawrah tables, dues_sessions, and 0018's library tables) are owned by
-- neondb_owner, and the default privileges that give mssn_app SELECT, INSERT and UPDATE on new
-- tables (set FOR ROLE mssn_migrator by docs/db-roles.sql) never applied to them. The Dawrah
-- tables were granted by hand; the library tables were not, so the app could not read them.
--
-- Every block below acts only where the role running it can: as neondb_owner (Render) it does
-- everything; as mssn_migrator it does what it may and skips the rest; on a database without the
-- production roles (the tests) it does nothing.

-- 1. The library tables: what every new table gives the app (0018 already granted DELETE).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mssn_app')
     AND pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE oid = 'public.library_materials'::regclass), 'MEMBER') THEN
    GRANT SELECT, INSERT, UPDATE ON public.library_materials, public.library_downloads TO mssn_app;
  END IF;
END $$;
--> statement-breakpoint

-- 2. Hand public tables and enum types owned by someone else to mssn_migrator, as
--    docs/db-roles.md expects, so later migrations run as the migrator can alter them. Owned
--    sequences and indexes move with their table; existing grants are kept.
DO $$
DECLARE
  obj record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mssn_migrator')
     OR NOT pg_has_role(current_user, 'mssn_migrator', 'MEMBER') THEN
    RETURN;
  END IF;
  FOR obj IN
    SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
      AND c.relowner <> 'mssn_migrator'::regrole AND pg_has_role(current_user, c.relowner, 'MEMBER')
  LOOP
    EXECUTE format('ALTER TABLE public.%I OWNER TO mssn_migrator', obj.name);
  END LOOP;
  FOR obj IN
    SELECT t.typname AS name FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typtype = 'e'
      AND t.typowner <> 'mssn_migrator'::regrole AND pg_has_role(current_user, t.typowner, 'MEMBER')
  LOOP
    EXECUTE format('ALTER TYPE public.%I OWNER TO mssn_migrator', obj.name);
  END LOOP;
END $$;
--> statement-breakpoint

-- 3. Safety net while Render still migrates as neondb_owner: tables it creates get the same
--    app rights as the migrator's. (The fix is Render's DATABASE_URL_UNPOOLED holding the
--    mssn_migrator string, as docs/db-roles.md step 9 says.)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mssn_app')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neondb_owner')
     AND pg_has_role(current_user, 'neondb_owner', 'MEMBER') THEN
    ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE ON TABLES TO mssn_app;
    ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO mssn_app;
  END IF;
END $$;
