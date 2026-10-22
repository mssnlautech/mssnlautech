# Database roles: migrator and app

Today the API connects as the project's owner role (`neondb_owner`), which can do anything: drop tables, rewrite the audit log, read other schemas. This guide replaces that with two roles:

| Role | Used by | Can | Cannot |
| --- | --- | --- | --- |
| `mssn_migrator` | `npm run db:migrate` (the Render pre-deploy command), `db:studio` | Owns the schema: create and alter tables, types, functions | Be a superuser, create roles or databases |
| `mssn_app` | the running API, the seed and `admin:create` scripts | `SELECT`, `INSERT`, `UPDATE`, `DELETE` on tables. On `audit_log`: `SELECT` and `INSERT` only | Any DDL, and `UPDATE`, `DELETE` or `TRUNCATE` on `audit_log` |

If the API is ever compromised, the attacker gets row access but cannot drop the schema or erase the audit trail. (The `audit_log` append-only trigger from migration `0002` is a second lock on the same door; both are kept on purpose.)

The SQL is in [db-roles.sql](db-roles.sql). Nothing here has been run against Neon. The script was run against an in-process Postgres (PGlite) in `test/db-roles.test.ts`, which checks the ownership and privilege results below, but it has not been tried on Neon itself.

## Create the roles with SQL, not the console

Neon's console, CLI and API create roles that are automatically members of `neon_superuser` and the `pg_read_all_data` / `pg_write_all_data` roles. A role like that can read and write every table regardless of the grants in this guide. Roles created with `CREATE ROLE` in the SQL editor get only what you grant them. That is why `db-roles.sql` creates both roles itself.

## Steps (do them on a Neon dev branch first)

1. **Branch.** In the Neon console, create a branch of your project (or use your existing dev branch). Roles are per project, but privileges and object ownership are per branch, so you apply this to each branch you use, production last.
2. **Edit a private copy of the script.** Copy `docs/db-roles.sql`, replace `REPLACE_WITH_MIGRATOR_PASSWORD` and `REPLACE_WITH_APP_PASSWORD` with long random passwords from a password manager (Neon requires at least 60 bits of entropy). Do not commit the edited copy.
3. **Run it.** Neon console, your branch, SQL Editor, connected as `neondb_owner`. Paste and run the whole script. It is safe to read first: it creates the two roles, hands existing tables, enum types, the audit trigger function and the `drizzle` bookkeeping schema to `mssn_migrator`, grants `mssn_app` row access, and revokes `UPDATE`, `DELETE`, `TRUNCATE` on `audit_log` and `CREATE` on the `public` schema.
4. **Check it** (still in the SQL editor):

   ```sql
   select has_table_privilege('mssn_app', 'public.audit_log', 'UPDATE') as app_can_update_audit,   -- false
          has_table_privilege('mssn_app', 'public.audit_log', 'INSERT') as app_can_insert_audit,   -- true
          has_table_privilege('mssn_app', 'public.members',   'DELETE') as app_can_delete_members, -- true
          has_schema_privilege('mssn_app', 'public', 'CREATE')          as app_can_create;         -- false

   select tableowner, count(*) from pg_tables where schemaname = 'public' group by 1;             -- all mssn_migrator
   select rolname, rolsuper, rolcreaterole, rolcreatedb, rolbypassrls
   from pg_roles where rolname in ('mssn_app', 'mssn_migrator');                                   -- all false
   ```

5. **Connection strings.** In the console, open Connect for the branch.
   - For `mssn_app`: choose the role, turn **Connection pooling on**, copy the string. The host contains `-pooler`. This is `DATABASE_URL`.
   - For `mssn_migrator`: choose the role, turn pooling **off**, copy the string. This is `DATABASE_URL_UNPOOLED`.
   - If a role is missing from the dropdown, take either string and replace the user and password in it.
6. **Switch the environment** (names only here; values in Render and your local `backend/.env.local`):

   | Variable | Before | After |
   | --- | --- | --- |
   | `DATABASE_URL` | pooled string for `neondb_owner` | pooled string for **`mssn_app`** |
   | `DATABASE_URL_UNPOOLED` | direct string for `neondb_owner` | direct string for **`mssn_migrator`** |

   The running API reads only `DATABASE_URL`. `DATABASE_URL_UNPOOLED` is read only by `drizzle-kit` (migrate, studio). On Render the pre-deploy command runs with the service's environment, so the service does hold the migrator string; if you want the running process never to hold it, run migrations from CI instead and leave `DATABASE_URL_UNPOOLED` out of the service.
7. **Apply the auth migration as the migrator.** `npm run db:migrate` (with the new `DATABASE_URL_UNPOOLED`). Tables it creates are readable and writable by `mssn_app` automatically through the default privileges in step 3.
8. **Stop using `neondb_owner`** for anything routine. Keep its password somewhere safe as the break-glass role.

## Things to know

- **A new append-only table needs its own revoke.** The default privileges give `mssn_app` all four row operations on every future table. If a later migration creates a table that must be append-only, add `REVOKE UPDATE, DELETE, TRUNCATE ON ... FROM mssn_app;` in that migration.
- **Run order matters for a database that already has data.** The ownership transfer only touches objects that exist when you run the script. Run it before, or at the same time as, the first migration you apply as `mssn_migrator`.
- **Seeding a dev branch** works as `mssn_app`: it only inserts rows.
- **`db:studio`** runs as the migrator and can see and change everything. Use it on dev branches only.
- **Rotating a password:** `ALTER ROLE mssn_app WITH PASSWORD '...';` in the SQL editor, then update `DATABASE_URL` in Render.
