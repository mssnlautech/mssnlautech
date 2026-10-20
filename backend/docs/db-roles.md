# Database roles: migrator and app

Today the API connects as the project's owner role (`neondb_owner`), which can do anything: drop tables, rewrite the audit log, read other schemas. This guide replaces that with two roles:

| Role | Used by | Can | Cannot |
| --- | --- | --- | --- |
| `mssn_migrator` | `npm run db:migrate` (the Render pre-deploy command), `db:studio` | Owns every table, type and function in `public` and the `drizzle` bookkeeping schema, so it can create and alter them | Be a superuser, create roles or databases |
| `mssn_app` | the running API, the dev seed and `admin:create` | Read and write rows, table by table (below) | Any DDL, temporary tables, `TRUNCATE`, changing or deleting audit rows, writing the `roles` table, reading `drizzle` |

If the API is ever compromised, the attacker gets row access only: no dropping the schema, no erasing the audit trail. (The `audit_log` append-only triggers from migration `0002` are a second lock on the same door; both are kept on purpose.)

Files:

- [db-roles.sql](db-roles.sql): creates the roles and sets every privilege. Safe to run again.
- [db-roles-verify.sql](db-roles-verify.sql): read-only checks, one row per check with an `ok` column.
- [db-roles-rollback.sql](db-roles-rollback.sql): undoes it all.

All three run in `test/db-roles.test.ts` against an in-process Postgres (PGlite) with every migration applied. That test also runs the real app as `mssn_app` (sign-up, sign-in, sessions, role changes, newsletter, rate-limit cleanup, `admin:create`, the dev seed) and drizzle's migrator as `mssn_migrator`. **None of it has been run on Neon yet.** Neon's own role handling is the part the test cannot cover.

## What `mssn_app` may do

Worked out from what `src/` reads, writes and deletes. Nothing gets `TRUNCATE`, `REFERENCES` or `TRIGGER`.

| Table | Privileges | Why |
| --- | --- | --- |
| `session` | select, insert, update, delete | sign-out, "sign out everywhere", revoking a session, password change and reset |
| `verification` | select, insert, update, delete | Better Auth deletes used and expired confirmation and reset tokens |
| `rate_limits` | select, insert, update, delete | upsert per attempt; a bucket is deleted after a provider outage, stale ones by the cleanup |
| `member_roles` | select, insert, update, delete | granting and revoking; the revoke takes a `FOR UPDATE` lock, which needs `UPDATE` |
| `user`, `account`, `members` | select, insert, update | sign-up, email confirmation, password changes, verification status. No account deletion exists, so no `DELETE` |
| `roles` | select | reference data written only by migration `0001` |
| `audit_log` | select, insert | append-only |
| every other table (dues, payments, payment_events, events, tickets, gpa_records, hostel_requests, cbt_\*, golden_ink_\*) | select, insert, update | no routes yet; the dev seed inserts into them. `DELETE` waits until a feature needs it |

Also: `USAGE` on schema `public` (no `CREATE`), `CONNECT` on the database (no `CREATE`, no `TEMPORARY`), `USAGE, SELECT` on sequences (none exist today; all keys are uuids). `PUBLIC` loses its default `CONNECT` and `TEMPORARY` on the database, `USAGE` on `public`, and `EXECUTE` on our functions.

## Create the roles with SQL, not the console

Neon's console, CLI and API create roles that are automatically members of `neon_superuser` and the `pg_read_all_data` / `pg_write_all_data` roles. A role like that can read and write every table regardless of the grants here. Roles created with `CREATE ROLE` in the SQL editor get only what they are granted, which is why `db-roles.sql` creates both roles itself.

## Runbook

Do it all on a Neon **dev branch** first, then production.

1. **Migrations first.** The script needs migrations `0000` to `0003` already applied (it stops if they are not). On a branch that is behind, run `npm run db:migrate` with the current `neondb_owner` direct URL. If `0003` fails on a seeded dev branch, see the note in [README.md](../README.md#local-setup).
2. **Make a restore point.** In the Neon console, create a branch from the branch you are about to change (call it `before-roles`). Branching is instant and is the simplest way back.
3. **Pick two passwords.** Generate two different random passwords, 20+ characters, letters and digits only (no `@ : / ? # %`, so they need no escaping in a URL). Store them in your password manager.
4. **Run the script.** Copy `docs/db-roles.sql` somewhere outside the repo, replace `REPLACE_WITH_MIGRATOR_PASSWORD` and `REPLACE_WITH_APP_PASSWORD`, then paste the whole file into the Neon SQL Editor for the branch, connected as `neondb_owner`, and run it. It runs in one transaction: an error changes nothing. Delete the edited copy afterwards.
   - A `WARNING ... is owned by ..., not mssn_migrator` line means an object belonged to some other role and was left alone. Find out why before going on.
5. **Verify.** Paste `docs/db-roles-verify.sql` into the SQL Editor and run it. In the first result every row must have `ok = true`. The second lists ownership: everything should say `mssn_migrator`. The file only reads the catalogs and ends with `ROLLBACK`.
6. **Build the two connection strings.** In the console, open **Connect** for the branch (or copy the existing strings and swap the user and password):

   ```text
   DATABASE_URL           = postgresql://mssn_app:<app password>@<endpoint>-pooler.<region>.aws.neon.tech/neondb?sslmode=verify-full
   DATABASE_URL_UNPOOLED  = postgresql://mssn_migrator:<migrator password>@<endpoint>.<region>.aws.neon.tech/neondb?sslmode=verify-full
   ```

   - `DATABASE_URL` is the **pooled** host (contains `-pooler`) with **`mssn_app`**. Only the running API reads it, and boot fails if it is not the pooled host.
   - `DATABASE_URL_UNPOOLED` is the **direct** host (no `-pooler`) with **`mssn_migrator`**. Only `drizzle-kit` reads it (`drizzle.config.ts`). Migrations need a real session, which the pooler's transaction mode does not give.
   - Use `sslmode=verify-full`: TLS with the certificate and host name checked. Neon's copied strings say `sslmode=require`, which the current `pg` driver treats as `verify-full` anyway but warns about. `verify-full` says what we mean and keeps working if that alias goes away. Leave any other parameters Neon adds (such as `channel_binding`) as they are.
7. **Check the migrator locally.** In `backend/.env.local`, set `DATABASE_URL_UNPOOLED` to the migrator string and run `npm run db:migrate`. It must finish without errors. With nothing new to apply it does nothing, and that proves it can reach and read `drizzle.__drizzle_migrations`. A `permission denied` here means step 5 did not pass.
8. **Check the app locally.** Set `DATABASE_URL` to the app string and run `npm run dev`. `curl localhost:10000/ready` must answer `{"status":"ready"}`. Then sign in through the frontend, or run `ALLOW_SEED=true npm run db:seed` on a dev branch, which only inserts rows.
9. **Switch Render.** In the backend service's environment, replace `DATABASE_URL` and `DATABASE_URL_UNPOOLED` with the two new strings and deploy. The pre-deploy `npm run db:migrate` now runs as the migrator. If it fails, the deploy stops and the old version keeps running. After the deploy: `/health` answers, `/ready` answers `ready` (it needs the proxy secret header in production), and sign-in works.
10. **Production last.** Repeat steps 1 to 9 on the production branch.
11. **Stop using `neondb_owner`** for anything routine. Keep its password as the break-glass role. Through its membership in `mssn_migrator` it can still change everything.

On Render the pre-deploy command runs with the service's environment, so the service holds the migrator string too. If you want the running process never to hold it, run migrations from CI instead and leave `DATABASE_URL_UNPOOLED` out of the service.

## Future migrations

Migrations run as `mssn_migrator`, so the default privileges set by the script apply to everything they create:

- **New tables:** `mssn_app` gets `SELECT, INSERT, UPDATE` automatically. Never `DELETE`.
- **The code deletes from the new table:** add `GRANT DELETE ON <table> TO mssn_app;` to that migration.
- **Append-only table** (like `audit_log`, or a ledger such as `payment_events` if it should never be edited): add `REVOKE UPDATE ON <table> FROM mssn_app;` to the migration that creates it. Consider a trigger like `0002`'s as well.
- **Reference data the app must not write** (like `roles`): `REVOKE INSERT, UPDATE ON <table> FROM mssn_app;` and seed it in the migration.
- **Sequences** (a `serial` or identity column): `USAGE, SELECT` for the app, automatically.
- **Functions:** `EXECUTE` is revoked from `PUBLIC` automatically. Trigger functions still fire. A function the app calls directly needs `GRANT EXECUTE ON FUNCTION ... TO mssn_app;`.
- **A new schema:** the migrator can create one, but the app gets nothing in it. Grant `USAGE` and table privileges, and add `ALTER DEFAULT PRIVILEGES FOR ROLE mssn_migrator IN SCHEMA <schema> ...`.
- **Extensions:** create them as `neondb_owner` in the SQL editor, not in a migration.
- Grants go into the migration file by hand: `drizzle-kit generate` produces only DDL. Use `npx drizzle-kit generate --custom` for a migration that is only SQL you write.
- After adding a table with special rules, add it to `expected_tables` in `db-roles-verify.sql` and to the expectations in `test/db-roles.test.ts`.

## Rollback

1. **Point the app back at the owner first.** In Render, set `DATABASE_URL` and `DATABASE_URL_UNPOOLED` back to the `neondb_owner` strings and deploy. Otherwise the API and the next migration lose their database the moment the roles go.
2. **Then either:**
   - run [db-roles-rollback.sql](db-roles-rollback.sql) in the SQL Editor as `neondb_owner`. It hands every object back, drops both roles' privileges and the roles themselves, and restores Postgres's default `PUBLIC` privileges. Or:
   - restore the branch from the `before-roles` restore point made in step 2. Note that this also throws away any rows written since then, so it is only for a dev branch or a rollback within minutes.
3. Run `npm run db:migrate` with the owner string to confirm migrations still work.

## Things to know

- **Rotating a password:** `ALTER ROLE mssn_app WITH PASSWORD '...';` in the SQL editor as `neondb_owner`, then update `DATABASE_URL` in Render and redeploy. Re-running `db-roles.sql` does not change passwords of existing roles.
- **Another role that should connect** (say, read-only reporting) needs its own `GRANT CONNECT ON DATABASE ...`, because `PUBLIC` no longer has it, plus its own `USAGE` and `SELECT` grants.
- **`db:studio`** runs as the migrator and can see and change everything. Use it on dev branches only.
- **Neon branches:** privileges and ownership live in each branch's data, so the script is run per branch. Branches created afterwards from a branch that has it inherit the result.
