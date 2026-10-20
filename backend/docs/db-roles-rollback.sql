-- Undoes db-roles.sql: hands everything back to the role running this (neondb_owner) and
-- removes mssn_app and mssn_migrator. Read the rollback section of db-roles.md first: switch
-- DATABASE_URL and DATABASE_URL_UNPOOLED back to neondb_owner BEFORE running this, or the
-- running API and the next deploy's migration lose their database.
--
-- Run in the Neon SQL Editor as neondb_owner, on the branch you are rolling back. One transaction.

BEGIN;

-- neondb_owner created both roles, so it holds ADMIN on them; membership lets it act for them.
GRANT mssn_migrator TO CURRENT_USER;
GRANT mssn_app TO CURRENT_USER;

-- The drizzle schema first, explicitly: a table can only be handed to an owner with CREATE on its
-- schema, so drizzle.__drizzle_migrations cannot come back while mssn_migrator owns drizzle.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'drizzle' AND pg_get_userbyid(nspowner) = 'mssn_migrator') THEN
    EXECUTE format('ALTER SCHEMA drizzle OWNER TO %I', current_user);
  END IF;
END $$;

-- Every other object the migrator owns (tables, types, the trigger function) comes back.
REASSIGN OWNED BY mssn_migrator TO CURRENT_USER;
-- Then every privilege granted to the two roles, and the migrator's default privileges, go away.
DROP OWNED BY mssn_app;
DROP OWNED BY mssn_migrator;

DROP ROLE mssn_app;
DROP ROLE mssn_migrator;

-- Postgres's defaults, which db-roles.sql had revoked from PUBLIC.
DO $$
BEGIN
  EXECUTE format('GRANT CONNECT, TEMPORARY ON DATABASE %I TO PUBLIC', current_database());
END $$;
GRANT USAGE ON SCHEMA public TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.audit_log_reject_changes() TO PUBLIC;

COMMIT;
