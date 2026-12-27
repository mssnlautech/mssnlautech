-- Read-only checks for the roles set up by db-roles.sql. Paste into the Neon SQL Editor (any
-- role that can read the catalogs, e.g. neondb_owner) after running db-roles.sql. Nothing is
-- written: the checks only ask Postgres what each role may do (has_*_privilege), they never try.
--
-- Query 1 is the verdict: one row per check, and `ok` must be true on every row.
-- Queries 2 and 3 are listings to eyeball (ownership and default privileges).

BEGIN TRANSACTION READ ONLY;

-- ── 1. Checks ───────────────────────────────────────────────────────────────────────────
WITH
privs(p, n) AS (VALUES ('SELECT', 1), ('INSERT', 2), ('UPDATE', 3), ('DELETE', 4), ('TRUNCATE', 5), ('REFERENCES', 6), ('TRIGGER', 7)),
-- What mssn_app should hold on each table. Any table not listed should hold the baseline.
expected_tables(tbl, want) AS (VALUES
  ('session',      'SELECT,INSERT,UPDATE,DELETE'),
  ('verification', 'SELECT,INSERT,UPDATE,DELETE'),
  ('rate_limits',  'SELECT,INSERT,UPDATE,DELETE'),
  ('member_roles', 'SELECT,INSERT,UPDATE,DELETE'),
  ('cbt_questions', 'SELECT,INSERT,UPDATE,DELETE'),
  ('dawrah_exam_questions', 'SELECT,INSERT,UPDATE,DELETE'),
  ('dawrah_exam_attempts', 'SELECT,INSERT,UPDATE,DELETE'),
  ('golden_ink_files', 'SELECT,INSERT,UPDATE,DELETE'),
  ('library_materials', 'SELECT,INSERT,UPDATE,DELETE'),
  ('roles',        'SELECT'),
  ('audit_log',    'SELECT,INSERT')
),
tables AS (SELECT tablename AS tbl FROM pg_tables WHERE schemaname = 'public'),
table_checks AS (
  SELECT 'mssn_app on table ' || t.tbl AS check_name,
         coalesce(e.want, 'SELECT,INSERT,UPDATE') AS expected,
         coalesce((SELECT string_agg(p, ',' ORDER BY n) FROM privs WHERE has_table_privilege('mssn_app', format('public.%I', t.tbl), p)), '') AS actual
  FROM tables t LEFT JOIN expected_tables e ON e.tbl = t.tbl
),
checks(check_name, expected, actual) AS (
  SELECT check_name, expected, actual FROM table_checks
  UNION ALL
  SELECT 'role attributes ' || rolname, 'login only',
         CASE WHEN rolcanlogin AND NOT (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls) THEN 'login only' ELSE 'has extra attributes' END
  FROM pg_roles WHERE rolname IN ('mssn_app', 'mssn_migrator')
  UNION ALL SELECT 'both roles exist', '2', (SELECT count(*)::text FROM pg_roles WHERE rolname IN ('mssn_app', 'mssn_migrator'))
  UNION ALL SELECT 'mssn_app is not a member of any role', '0',
         (SELECT count(*)::text FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member WHERE r.rolname = 'mssn_app')
  UNION ALL SELECT 'mssn_migrator is not a member of any role', '0',
         (SELECT count(*)::text FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member WHERE r.rolname = 'mssn_migrator')
  -- audit_log, spelled out
  UNION ALL SELECT 'mssn_app cannot UPDATE audit_log',   'false', has_table_privilege('mssn_app', 'public.audit_log', 'UPDATE')::text
  UNION ALL SELECT 'mssn_app cannot DELETE audit_log',   'false', has_table_privilege('mssn_app', 'public.audit_log', 'DELETE')::text
  UNION ALL SELECT 'mssn_app cannot TRUNCATE audit_log', 'false', has_table_privilege('mssn_app', 'public.audit_log', 'TRUNCATE')::text
  UNION ALL SELECT 'audit_log append-only triggers enabled', '2',
         (SELECT count(*)::text FROM pg_trigger WHERE tgrelid = 'public.audit_log'::regclass AND tgname IN ('audit_log_no_update_delete', 'audit_log_no_truncate') AND tgenabled = 'O')
  -- schemas
  UNION ALL SELECT 'mssn_app USAGE on schema public',       'true',  has_schema_privilege('mssn_app', 'public', 'USAGE')::text
  UNION ALL SELECT 'mssn_app CREATE on schema public',      'false', has_schema_privilege('mssn_app', 'public', 'CREATE')::text
  UNION ALL SELECT 'PUBLIC CREATE on schema public',        'false', has_schema_privilege('public', 'public', 'CREATE')::text
  UNION ALL SELECT 'mssn_migrator CREATE on schema public', 'true',  has_schema_privilege('mssn_migrator', 'public', 'CREATE')::text
  UNION ALL SELECT 'schema drizzle owned by mssn_migrator', 'mssn_migrator',
         coalesce((SELECT pg_get_userbyid(nspowner)::text FROM pg_namespace WHERE nspname = 'drizzle'), '(no drizzle schema: run db:migrate first)')
  UNION ALL SELECT 'mssn_app USAGE on schema drizzle', 'false',
         CASE WHEN to_regnamespace('drizzle') IS NULL THEN 'false' ELSE has_schema_privilege('mssn_app', 'drizzle', 'USAGE')::text END
  -- database
  UNION ALL SELECT 'mssn_app CONNECT',            'true',  has_database_privilege('mssn_app', current_database(), 'CONNECT')::text
  UNION ALL SELECT 'mssn_app CREATE on database', 'false', has_database_privilege('mssn_app', current_database(), 'CREATE')::text
  UNION ALL SELECT 'mssn_app TEMPORARY',          'false', has_database_privilege('mssn_app', current_database(), 'TEMPORARY')::text
  UNION ALL SELECT 'PUBLIC CONNECT',              'false', has_database_privilege('public', current_database(), 'CONNECT')::text
  UNION ALL SELECT 'mssn_migrator CREATE on database (for the drizzle schema)', 'true', has_database_privilege('mssn_migrator', current_database(), 'CREATE')::text
  -- functions and ownership
  UNION ALL SELECT 'mssn_app cannot EXECUTE audit_log_reject_changes()', 'false',
         has_function_privilege('mssn_app', 'public.audit_log_reject_changes()', 'EXECUTE')::text
  UNION ALL SELECT 'tables in public and drizzle not owned by mssn_migrator', '0',
         (SELECT count(*)::text FROM pg_tables WHERE schemaname IN ('public', 'drizzle') AND tableowner <> 'mssn_migrator')
  UNION ALL SELECT 'default privileges for future tables', 'SELECT,INSERT,UPDATE',
         coalesce((SELECT string_agg(x.privilege_type, ',' ORDER BY CASE x.privilege_type WHEN 'SELECT' THEN 1 WHEN 'INSERT' THEN 2 WHEN 'UPDATE' THEN 3 ELSE 9 END)
                   FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) x
                   WHERE d.defaclrole = 'mssn_migrator'::regrole AND d.defaclnamespace = 'public'::regnamespace
                     AND d.defaclobjtype = 'r' AND x.grantee = 'mssn_app'::regrole), '')
)
SELECT check_name, expected, actual, expected = actual AS ok FROM checks ORDER BY ok, check_name;

-- ── 2. Who owns what (everything in public and drizzle should say mssn_migrator) ────────
SELECT n.nspname AS schema, c.relname AS name,
       CASE c.relkind WHEN 'r' THEN 'table' WHEN 'p' THEN 'table' WHEN 'v' THEN 'view' WHEN 'm' THEN 'materialized view' WHEN 'S' THEN 'sequence' END AS kind,
       pg_get_userbyid(c.relowner) AS owner
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname IN ('public', 'drizzle') AND c.relkind IN ('r', 'p', 'v', 'm', 'S')
ORDER BY owner, schema, name;

-- ── 3. Default privileges set for objects the migrator will create ──────────────────────
SELECT pg_get_userbyid(d.defaclrole) AS creator, coalesce(n.nspname, '(all schemas)') AS schema,
       CASE d.defaclobjtype WHEN 'r' THEN 'tables' WHEN 'S' THEN 'sequences' WHEN 'f' THEN 'functions' WHEN 'T' THEN 'types' ELSE d.defaclobjtype::text END AS objects,
       d.defaclacl AS acl
FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
ORDER BY 1, 2, 3;

ROLLBACK;
