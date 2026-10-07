# backend

Standalone API for MSSN LAUTECH: Fastify, Drizzle ORM, Postgres on Neon. It exposes no business routes yet, only the security baseline plus `GET /health` and `GET /ready`. Deployed as its own Render service (settings in the [root README](../README.md)).

## Layout

```
src/
  server.ts        entry: env, logger, pool, app, graceful shutdown
  app.ts           Fastify setup: helmet, cors, cookies, rate limit, error handler
  env.ts           zod env validation (fails fast, never prints values)
  logger.ts        pino with redaction
  routes/          route plugins (health only for now)
  lib/             errors (AppError, public error mapping), cookie defaults
  domain/          constants the database enforces as enums
  db/
    index.ts       pg Pool + Drizzle client
    schema/        one file per domain
    migrations/    generated SQL (do not edit 0000), plus two hand-written ones
    seed.ts        local development data
drizzle.config.ts  drizzle-kit config (uses the unpooled URL)
```

## Local setup

1. Node 22 or newer. `npm ci`.
2. In the Neon console create a **branch** of your project for development (never develop against the production branch). Copy its two connection strings: the **pooled** one (host contains `-pooler`) and the **direct** one.
3. `cp .env.example .env.local` and fill in:
   - `DATABASE_URL`: the pooled string. Used by the running API.
   - `DATABASE_URL_UNPOOLED`: the direct string. Used only by drizzle-kit (`db:migrate`, `db:studio`). Migrations need a real session, which pgbouncer's transaction pooling does not give. The API never reads this variable.
4. `npm run db:migrate` applies the migrations to your dev branch.
5. `ALLOW_SEED=true npm run db:seed` loads fake data. It refuses to run if `NODE_ENV=production` or `ALLOW_SEED` is not `true`, and is safe to run twice.
6. `npm run dev`, then `curl localhost:10000/health` and `curl localhost:10000/ready`.

Scripts: `dev`, `build`, `start` (runs `dist/`), `lint`, `typecheck`, `db:generate`, `db:migrate`, `db:studio`, `db:seed`.

Changing the schema: edit `src/db/schema/`, run `npm run db:generate`, **read the SQL**, commit it. Never edit a migration that has been applied anywhere.

## Security baseline

- **Env**: validated with zod at boot. Errors list variable names and rules, never values. `DATABASE_URL` must be the pooled Neon URL and the migration URL must be the direct one; mixing them up is rejected.
- **Validation**: every route must run its input through `parseInput` (zod) in `lib/errors.ts`. The frontend's schemas are for form feedback only and are never trusted.
- **Errors**: one handler. Clients only ever see `{ error: { code, message, issues? }, requestId }`. Framework and database messages never reach them, stack traces go to the log only.
- **Logging**: pino. `authorization`, `cookie`, `set-cookie`, `password`, `token` and `email` are redacted. Query strings are dropped from logged URLs (reset links carry tokens), and Postgres `detail` (which quotes row values) is stripped from logged errors. Each request gets a server-generated id, returned as `x-request-id`; an incoming one is ignored.
- **Limits**: 100 KB bodies, 15 s request timeout, 100 requests/minute/IP (in memory, correct for one instance; move to a shared store before running more than one).
- **Headers**: helmet defaults, no `x-powered-by`.
- **CORS**: exact origins from `CORS_ALLOWED_ORIGINS`, no wildcard (rejected at boot), https required in production. Empty means no cross-origin browser access.
- **Cookies**: `lib/cookies.ts` holds the defaults the auth task must use: `httpOnly`, `SameSite=Lax`, `Secure` in production.
- **Shutdown**: on SIGTERM/SIGINT the server stops accepting connections, finishes in-flight requests, then ends the pool. A 10 s watchdog forces exit.
- `/health` never touches the database. `/ready` runs `select 1` with a 3 s cap and answers `503` without detail on failure.

### Client IP behind Render (`TRUST_PROXY`)

Rate limiting and the audit log need the real client IP. `TRUST_PROXY` is the number of proxy hops to trust in `X-Forwarded-For`, counted from the right. It must be set explicitly in production (boot fails otherwise) and plain `true` is not accepted, because trusting the whole header lets a client forge its own IP.

What I could establish about Render: it appends to `X-Forwarded-For` and does not strip a value the client sent; Render community threads recommend `True-Client-IP` for the client address and report that **3** hops are in front of an Express app (these are community reports, not Render documentation, and Render's own docs say nothing on this). I could not test against a live Render service from here, so treat `3` as a starting guess and verify after the first deploy:

1. Deploy with `TRUST_PROXY=3` and `LOG_LEVEL=info`.
2. Find your public IP (`curl ifconfig.me`).
3. Request any route with a forged header: `curl -H 'X-Forwarded-For: 6.6.6.6' https://<service>/health`.
4. In the Render logs, `remoteAddress` on that request must equal your real IP. If it shows `6.6.6.6` the number is too high (forgeable); if it shows a Render or Cloudflare address it is too low (everyone shares one rate-limit bucket). Adjust and repeat.

The hop-count logic itself is verified locally: with `X-Forwarded-For: 6.6.6.6, 203.0.113.7, 198.51.100.1` and a peer address of `10.0.0.9`, hops `1`, `2`, `3` give `198.51.100.1`, `203.0.113.7`, `6.6.6.6`, and `false` gives `10.0.0.9`.

### How the browser reaches the API

Cookies are `httpOnly`, `Secure` (production), `SameSite=Lax`, so the browser must reach the API on the same site. Two ways:

- **Subdomain (recommended): `api.mssnlautech.org`.** Same site as `mssnlautech.org`, so Lax cookies work (set the cookie `Domain` to `mssnlautech.org`). Set `CORS_ALLOWED_ORIGINS=https://mssnlautech.org`. Render sees real client connections, so IPs and rate limits are accurate, there is no extra hop, and the services scale independently. Cost: requests are cross-origin, so CORS is in play, and because Lax cookies are still sent on same-site cross-origin requests, the auth task must add an `Origin` check on state-changing routes.
- **Next rewrite (`/api/*` to the backend).** Fully same-origin: no CORS and host-only cookies. Cost: every call goes through the Next server (extra hop and latency, proxy timeouts apply), the backend sees Next's address unless forwarding is set up carefully, which changes the `TRUST_PROXY` count and makes IP rate limiting easy to get wrong.

The code supports both: only `CORS_ALLOWED_ORIGINS`, `TRUST_PROXY` and the cookie `Domain` differ.

## Schema decisions

Conventions: uuid keys from `gen_random_uuid()` (core Postgres, no extension); `created_at`/`updated_at` timestamptz on every table except `audit_log`; money is integer kobo; statuses are Postgres enums; every FK has an explicit `ON DELETE` and an index with that column leading; free-text columns have length checks because the database is the last line of defence against hostile input. `updated_at` is set by Drizzle on `update()`; raw SQL updates must set it themselves.

- **members** is a profile keyed to the auth user by `user_id` (text, unique), not by reusing the auth id as the primary key. This keeps our uuids independent of whatever id format the auth library uses. The portal loads the member by `user_id` anyway, so it costs no extra query. There is no foreign key to the auth user yet; the auth task adds it. No email and no password hash live here. `matric_number` is unique with a check for 10 digits starting `20`. Faculty, department and residential area are plain text (those lists are unconfirmed and enums are painful to change); level and gender are enums.
- **Case-insensitive uniqueness**: instead of `lower()` expression indexes, identity-like text (emails, codes, slugs, references) is stored in one canonical case enforced by a `CHECK`, with a plain unique index. Lookups then use a normal index. The app must normalise before insert and lookup (lower-case emails and slugs, upper-case codes).
- **roles / member_roles**: roles are rows (seeded by migration `0001`), a member has none by default. Role grants are plain rows; only a super admin should be allowed to write them (enforce in the API).
- **dues / payments / payment_events**: `payments.member_id` is `SET NULL` on member deletion so the ledger survives account erasure. `UNIQUE(provider, provider_reference)` makes charge creation idempotent; `payment_events` has `UNIQUE(provider, event_id)` so replayed webhooks are ignored (insert first, process only if the insert succeeded). A succeeded payment must have `paid_at` and a receipt reference (check constraint). Kobo is `integer`: max about ₦21 million per row.
- **events / tickets**: `tickets.event_slug` references `events.slug` (as requested), with `ON UPDATE CASCADE` and `ON DELETE RESTRICT`. Ticket codes default in the database to `T-` plus 16 hex characters from `gen_random_uuid()` (about 60 random bits), so a code is never sequential even if the app forgets to set one. One ticket per member per event.
- **gpa_records**: one per member. CGPA and target are `numeric(3,2)` (returned as strings by `pg`). The planner draft is `jsonb`, size-capped to 20 KB because the client supplies it.
- **hostel_requests**: reference defaults to `HR-` plus random hex. A `matched` request must carry the match details.
- **CBT**:
  - Correct answers live in their own table, `cbt_answer_keys`, so no query that lists or draws questions can leak them by accident.
  - `expires_at` is set by the server when the attempt starts and is the only deadline the grader honours.
  - `cbt_attempt_answers` rows are created at start, one per drawn question, so grading never trusts a client-sent question list.
  - One attempt per member per test for single-attempt tests: the attempt carries a copy of the test's `single_attempt` flag kept in sync by a composite foreign key (`ON UPDATE CASCADE`), so it cannot be forged, and a partial unique index uses it. Consequence: switching a test to single-attempt fails if someone already has several attempts on it.
  - A second partial unique index allows only one `in_progress` attempt per member per test, which stops start-spamming.
  - Questions and tests are `RESTRICT` against attempts: retire them, do not delete them.
- **golden_ink**: submissions are one per email (stored lower-case). The competition rules require the final essay and a first draft, so files are a child table (`golden_ink_files`, kind `essay`/`first_draft`) rather than columns on the submission. Only metadata and the object-storage key are stored, never bytes. Certificates have a random verification code (`GI-` plus 12 hex characters).
- **audit_log**: append-only, enforced by triggers (migration `0002`) that reject `UPDATE`, `DELETE` and `TRUNCATE` for every role. `actor_member_id` deliberately has no foreign key, because a `SET NULL` would need to update audit rows when a member is deleted. It stores an IP hash only: hash with an HMAC and a server secret, never the raw address. It has no `updated_at`, for the same reason.

## Migrations

- `0000_initial_schema.sql`: generated by drizzle-kit from the schema.
- `0001_seed_roles.sql`: the four role rows (idempotent).
- `0002_audit_log_append_only.sql`: the append-only triggers.

None of them has been run against a database yet. Review the SQL, then run `npm run db:migrate` against your Neon dev branch first.
