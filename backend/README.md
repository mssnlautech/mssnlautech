# backend

Standalone API for MSSN LAUTECH: Fastify, Drizzle ORM, Postgres on Neon, Better Auth for accounts. It has the security baseline, `GET /health` and `GET /ready`, email-and-password authentication with roles, the newsletter signup (Brevo double opt-in), and the member portal's routes: profile, GPA, hostel requests, event tickets, CBT, and dues and Sadaqah through Paystack ([docs/portal-api.md](docs/portal-api.md)). The frontend portal reads them (see [Frontend wiring](docs/portal-api.md#frontend-wiring)). It is meant to run as its own Render service. It isn't deployed yet; see Status in the [root README](../README.md#status).

## Layout

```
src/
  server.ts        entry: env, logger, pool, app, graceful shutdown
  app.ts           Fastify setup: helmet, cors, cookies, CSRF origin check, error handler, route scopes
  env.ts           zod env validation (fails fast, never prints values)
  logger.ts        pino with redaction
  auth/            Better Auth setup, registration, rate limiter, Turnstile, mailer, audit, guards
  admin/           the one-off admin:create, mail:test and golden-ink:export CLIs
  newsletter/      Brevo double opt-in client
  payments/        Paystack client and webhook signature check, payment settlement
  routes/          health, auth (public + account), me, admin, newsletter, gpa, hostel, emergency,
                   counseling, events, cbt, cbt-admin, payments
  lib/             errors (AppError, public error mapping), unique-violation lookup, cookie defaults, email formatting
  domain/          rules used by validation: academics lists, passwords, email, registration, gpa, hostel, emergency, counseling, cbt
  db/
    index.ts       pg Pool + Drizzle client
    schema/        one file per domain (auth tables included)
    migrations/    generated SQL (do not edit applied ones), plus hand-written ones
    seed.ts        guarded runner; seed-data.ts holds the fake data
docs/              auth-api.md, newsletter-api.md, portal-api.md, db-roles (.md, .sql, -verify.sql, -rollback.sql),
                   matric-conflicts.md, production-checklist.md
test/              vitest suites (run on an in-process Postgres)
drizzle.config.ts  drizzle-kit config (uses the unpooled URL)
```

## Routes

| Method and path | Who can call it | What it does |
| --- | --- | --- |
| `GET /health` | anyone, no proxy secret needed | Liveness. Never touches the database. |
| `GET /ready` | through the proxy | Readiness: `select 1` with a 3 s cap, `503` on failure. |
| `POST /api/auth/register` | public | Sign-up: auth user, credential account and member profile in one transaction. |
| `POST /api/auth/sign-in/email` | public | Sign in with email and password. |
| `GET /api/auth/verify-email` | public | The email confirmation link. |
| `POST /api/auth/send-verification-email` | public | Resend the confirmation email. |
| `POST /api/auth/request-password-reset` | public | Send a reset link. |
| `POST /api/auth/reset-password` | public | Set a new password with a reset token. |
| `POST /api/auth/sign-out` | public | End the current session, if there is one. |
| `POST /api/auth/change-password` | signed in | Change the password; signs out other sessions. |
| `GET /api/auth/sessions` | signed in | List this member's sessions. |
| `DELETE /api/auth/sessions/:id` | signed in | End one session. |
| `POST /api/auth/sign-out-all` | signed in | End every session. |
| `GET /api/me` | signed in | The current member, their email and roles. |
| `PATCH /api/me/profile` | signed in | Edit their own details. Name and gender lock once verified. |
| `PUT /api/admin/members/:matric/roles/:role` | super admin | Grant a role. |
| `DELETE /api/admin/members/:matric/roles/:role` | super admin | Revoke a role. The last super admin can't be removed. |
| `PUT /api/admin/members/:matric/verification` | super admin | Mark a member verified or unverified. |
| `POST /api/newsletter/subscribe` | public | Start the Brevo double opt-in. |
| `GET`, `PUT /api/gpa` | signed in | The member's saved CGPA, target and planner draft. |
| `GET`, `POST /api/hostel/requests` | signed in; posting needs a verified member | Their hostel requests; submit one (one open at a time). |
| `GET`, `POST /api/emergency/requests` | signed in; posting needs a verified member | Their emergency requests and Welfare's decisions; ask for help (one pending at a time). |
| `/api/counseling/threads/...` | signed in; posting needs a verified member | Their counseling threads; start one (up to three open); write back. Anonymous to staff (see below). |
| `GET /api/events/:slug`, `POST`/`DELETE /api/events/:slug/registration` | signed in | Seats left and their ticket; register (ticket emailed); cancel. |
| `GET /api/tickets`, `GET /api/tickets/:code` | signed in | Their tickets. |
| `/api/cbt/...` | verified member | List tests; start or resume an attempt; save answers; submit and get the result. |
| `GET /api/dues`, `POST /api/dues/checkout` | verified member | This session's dues and history; pay through Paystack. |
| `POST /api/payments/sadaqah/checkout`, `GET /api/payments`, `GET /api/payments/:reference` | signed in | Give Sadaqah; payment history; check a payment on return from Paystack. |
| `POST /api/payments/paystack/webhook` | Paystack only (signature) | Records how a payment ended. No proxy secret. |
| `/api/admin/hostel/...` | welfare, super admin | The hostel queue; review, match, close. |
| `/api/admin/emergency/...` | welfare, super admin | Emergency requests; approve or decline with a note. |
| `/api/admin/counseling/...`, `/api/admin/counselors` | welfare, super admin | The counseling inbox; route, reply, close; the counselor list. |
| `/api/admin/events/...`, `/api/admin/tickets/:code/check-in` | PRO, super admin | Ticketing details, attendee lists, door check-in. |
| `/api/admin/cbt/...` | director of studies (tutorial), madrasah coordinator (madrasah), super admin | Tests, question banks with answer keys, results. |
| `/api/admin/dues/sessions` | super admin | Set a session's dues. |
| `/api/admin/payments` | financial secretary (read-only), super admin | The payment ledger. |

Every route except `/health` and the Paystack webhook needs the proxy secret once `BACKEND_PROXY_SECRET` is set. "Signed in" means a confirmed, signed-in member. The full contracts are in [docs/auth-api.md](docs/auth-api.md), [docs/newsletter-api.md](docs/newsletter-api.md) and [docs/portal-api.md](docs/portal-api.md).

## Local setup

1. Node 22.12 or newer (`engines` in `package.json`). `npm ci`.
2. In the Neon console create a **branch** of your project for development (never develop against the production branch). Copy its two connection strings: the **pooled** one (host contains `-pooler`) and the **direct** one.
3. `cp .env.example .env.local` (a `.env` file works too; `.env.local` wins) and fill in every variable in it. The database ones:
   - `DATABASE_URL`: the pooled string. Used by the running API.
   - `DATABASE_URL_UNPOOLED`: the direct string. Used only by drizzle-kit (`db:migrate`, `db:studio`). Migrations need a real session, which pgbouncer's transaction pooling does not give. The API never reads this variable.
4. `npm run db:migrate` applies the migrations to your dev branch.
5. `ALLOW_SEED=true npm run db:seed` loads fake data. It refuses to run if `NODE_ENV=production` or `ALLOW_SEED` is not `true`, and is safe to run twice.
6. `npm run dev`, then `curl localhost:10000/health` and `curl localhost:10000/ready`.

Scripts: `dev`, `build`, `start` (runs `dist/`), `lint`, `typecheck`, `test`, `db:generate`, `db:migrate`, `db:studio`, `db:seed`, `admin:create`, `mail:test`, `golden-ink:export` ([docs/golden-ink-api.md](docs/golden-ink-api.md#export-command-no-website-sign-in-needed)).

Migration `0003` adds a foreign key from `members.user_id` to the new auth `user` table. It fails if `members` already holds rows whose `user_id` is not a real auth user, which is exactly what the earlier dev seed created (`seed-user-aisha`, `seed-user-yusuf`). If you seeded your Neon dev branch, clear it first (dev branches only): `truncate members cascade;` in the SQL editor, then migrate and re-seed. The migrations run in one transaction, so a failure leaves the database unchanged.

Changing the schema: edit `src/db/schema/`, run `npm run db:generate`, **read the SQL**, commit it. Never edit a migration that has been applied anywhere.

## Environment validation

`src/env.ts` validates every variable with zod once, at boot. On failure the server exits and prints each bad variable's name and the rule it broke, never its value. Beyond types and formats it checks that:

- `DATABASE_URL` is the pooled Neon URL and `DATABASE_URL_UNPOOLED` the direct one;
- `CORS_ALLOWED_ORIGINS` and `TRUSTED_ORIGINS` are exact origins with no wildcard or path, and `TRUSTED_ORIGINS` includes `APP_URL`;
- `NEWSLETTER_CONFIRM_REDIRECT_URL` is a page on `APP_URL`;
- `AUDIT_HMAC_SECRET` and `BACKEND_PROXY_SECRET` differ from `BETTER_AUTH_SECRET` and from each other.

With `NODE_ENV=production` it also requires `BACKEND_PROXY_SECRET` and an explicit `TRUST_PROXY`, https for every origin and the newsletter redirect, and a real Turnstile secret rather than one of Cloudflare's test keys.

## Security baseline

- **Env**: validated with zod at boot. Errors list variable names and rules, never values. `DATABASE_URL` must be the pooled Neon URL and the migration URL must be the direct one; mixing them up is rejected.
- **Validation**: every route must run its input through `parseInput` (zod) in `lib/errors.ts`. The frontend's schemas are for form feedback only and are never trusted.
- **Errors**: one handler. Clients only ever see `{ error: { code, message, issues? }, requestId }`. Framework and database messages never reach them, stack traces go to the log only.
- **Logging**: pino. `authorization`, `cookie`, `set-cookie`, `password`, `token` and `email` are redacted. Query strings are dropped from logged URLs (reset links carry tokens), and Postgres `detail` (which quotes row values) is stripped from logged errors. Each request gets a server-generated id, returned as `x-request-id`; an incoming one is ignored.
- **Limits**: 100 KB bodies, 15 s request timeout, 100 requests/minute/IP (in memory, correct for one instance; move to a shared store before running more than one).
- **Headers**: helmet defaults, no `x-powered-by`.
- **CSRF**: every `POST`/`PUT`/`PATCH`/`DELETE` needs an `Origin` header listed in `TRUSTED_ORIGINS`; a missing one is refused (a route can opt out with `config: { skipOriginCheck: true }`, meant for signature-verified webhooks).
- **CORS**: exact origins from `CORS_ALLOWED_ORIGINS`, no wildcard (rejected at boot), https required in production. Empty means no cross-origin browser access, which is the intended setup with the same-origin rewrite.
- **Cookies**: `httpOnly`, `SameSite=Lax`, host-only, `Secure` and `__Host-` prefixed in production. Set in `auth/auth.ts`; `lib/cookies.ts` has the same defaults for any other cookie.
- **Shutdown**: on SIGTERM/SIGINT the server stops accepting connections, finishes in-flight requests, then ends the pool. A 10 s watchdog forces exit.
- `/health` never touches the database. `/ready` runs `select 1` with a 3 s cap and answers `503` without detail on failure.

### Client IP behind the frontend host and Render (`TRUST_PROXY`)

Rate limiting, the audit log's IP hash and Turnstile's `remoteip` all use `request.clientIp` (`src/auth/proxy.ts`), never `request.ip`, and lint refuses `request.ip`. `clientIp` is the `X-Forwarded-For` entry chosen by `TRUST_PROXY` **only** when the request carried `X-Mssn-Proxy-Secret` matching `BACKEND_PROXY_SECRET`. Otherwise (and on `/health`) it is the TCP peer. Requests without the secret are refused before they reach a route anyway, so a forged header gets nowhere.

`TRUST_PROXY` is the number of proxy hops to trust, counted from the right. It must be set explicitly in production (boot fails otherwise), and plain `true` is not accepted. The hop count for the production path, the reasoning behind the starting value, and the forged-header check to run after the first deploy are in [docs/production-checklist.md](docs/production-checklist.md#client-ip-and-trust_proxy).

The hop-count logic itself is verified locally: with `X-Forwarded-For: 6.6.6.6, 203.0.113.7, 198.51.100.1` and a peer address of `10.0.0.9`, hops `1`, `2`, `3` give `198.51.100.1`, `203.0.113.7`, `6.6.6.6`, and `false` gives `10.0.0.9`.

The request log's `remoteAddress` is the TCP peer (Render's proxy), not the client. That line is written before the secret is checked, so a forwarded value there could be forged.

### How the browser reaches the API

The chosen design is a **Next proxy rewrite** from `/api/*` to this service: the browser only ever talks to the site's own origin, so the session cookie is host-only (no `Domain`, `__Host-` prefix in production) and no CORS is involved. The frontend's `proxy.ts` adds the shared secret on the way through; the exact file is in [docs/auth-api.md](docs/auth-api.md#1-same-origin-access-through-a-next-rewrite).

Because every `/api/*` request must carry the secret, a browser cannot call this service directly in production, so leave `CORS_ALLOWED_ORIGINS` empty there.

An `api.` subdomain would also work (the cookie would need a `Domain`, which conflicts with `__Host-`, and CORS would have to be configured) and is not what this code is set up for.

## Authentication

Email and password only, through Better Auth (1.7) with its Drizzle adapter. Its four tables (`user`, `session`, `account`, `verification`) live in `src/db/schema/auth.ts`, so one migration history covers everything. The full request/response contract for the frontend is in [docs/auth-api.md](docs/auth-api.md).

How it is built:

- **Only an allowlist of Better Auth endpoints is reachable.** The Fastify routes in `routes/auth.ts` build each request to Better Auth from fields they validated themselves. The rest of its API (update-user, change-email, social sign-in, its own sign-up, session listing with tokens, ...) is never exposed.
- **Registration is our own endpoint** (`POST /api/auth/register`) so the auth user, the credential account and the `members` profile are written in one transaction. There is never an auth user without a profile, and the foreign key from `members.user_id` to the auth user (migration `0003`) makes the reverse impossible too.
- **Email**: trimmed and lower-cased before every insert and lookup (and a database check refuses anything else). Any provider is allowed. Disposable domains and their subdomains are refused using `disposable-email-domains-js` (a maintained mirror of the disposable-email-domains list; update the package to refresh it) plus `EXTRA_BLOCKED_EMAIL_DOMAINS` in `src/domain/email.ts` for anything it misses.
- **Passwords**: 8 to 128 characters, a short common-password list refused (`src/domain/passwords.ts`). Better Auth's default hashing (scrypt, async) is kept: it is memory-hard, runs off the event loop and is well reviewed, and changing it would add risk without a clear gain.
- **Email verification is required** before sign-in works and before any protected route answers (checked in both places). Confirmation links are valid 24 hours; password reset links 1 hour and single use, stored hashed. Mail goes through the Brevo transactional API off the request path; nothing in a log contains an address, a link or a token.
- **Sessions**: 7 days, sliding (refreshed at most daily). The cookie is `httpOnly`, `SameSite=Lax`, host-only, and `Secure` with the name `__Host-mssn_session` in production. A password change or reset signs out every other session. `GET /api/auth/sessions`, `DELETE /api/auth/sessions/:id` and `POST /api/auth/sign-out-all` give members control. Raw IPs are never stored (Better Auth's IP tracking is off).
- **Rate limiting** (`auth/rate-limit.ts`): per IP and per email, counters in Postgres, waits that grow but are capped (never a permanent lock), HMAC-keyed so no IP or email is stored. Sign-in is limited per account-and-address, so an attacker's failures slow only the attacker. A high per-account ceiling remains against distributed guessing, capped at 15 minutes.
- **Bot protection**: Cloudflare Turnstile on sign-up and password-reset request, verified server side. A missing, failed or unverifiable token (including Cloudflare being unreachable) refuses the request.
- **Roles**: `requireAuth` and `requireRole(...)` preHandlers in `auth/guards.ts`. Everything outside the public allowlist is registered in a scope that requires a confirmed, signed-in member by default. Only a super admin can grant or revoke roles, and the last super admin cannot be removed. The first super admin comes from `npm run admin:create -- --email <address>`: the person registers and confirms their email first, it refuses to run in production without `--confirm-production`, and there is no HTTP route for it.
- **Member verification** (`members.verification_status`, default `unverified`) is separate from email confirmation. A matric number typed at sign-up proves nothing, so only a super admin can mark a member `verified`, through an audited endpoint. Sensitive data is meant to be gated on it with `requireVerifiedMember`. Conflicts over a matric number: [docs/matric-conflicts.md](docs/matric-conflicts.md).
- **Audit log** (client IP stored only as an HMAC-SHA256 with `AUDIT_HMAC_SECRET`): sign-in success and failure, password change and reset, role grants and revokes, verification changes, session revokes. Role and verification changes are written in the same transaction as the change.
- **Least-privilege database roles**: [docs/db-roles.md](docs/db-roles.md).

### Where Better Auth could not meet a requirement

- **Sign-up with a profile and no enumeration.** Better Auth 1.7 hides existing accounts on its own sign-up (a synthetic user plus an "already exists" hook), but it has no place for the member profile, cannot make the profile atomic with the user, and would reveal a taken matric number. So sign-up is our endpoint and Better Auth's is switched off.
- **`__Host-` cookie prefix.** Better Auth only knows `__Secure-`. The result is produced by turning its secure-prefix logic off, setting the `Secure` attribute ourselves and naming the cookie `__Host-mssn_session` explicitly. A test checks the resulting header.
- **Single-use email confirmation.** The confirmation link is a signed, expiring token (24 hours), not a stored one-time code, so it can be opened twice within its life. The second open only repeats the confirmation of an already confirmed address and signs nobody in. Password reset tokens are genuinely single use.
- **Rate limits keyed by email.** Better Auth's limiter is per IP and path only, so ours replaces it (it is switched off).
- **Timing.** Better Auth already hashes a dummy password for unknown sign-in addresses and holds "resend confirmation" to 500 ms. Its reset request skips a database write for unknown addresses, and sign-up work differs by outcome, so sign-up, reset request and resend are all held to a minimum of 600 ms (`responseFloorMs`). That blunts timing attacks; it does not make a determined, well-instrumented attacker impossible.
- **A side channel that remains.** The web responses never differ, but the email does. Someone registering with an address they control can tell from what they receive that the registration was refused. The refusal email does not say why, so a taken matric number is not distinguishable from other failures on the web page, but anyone who gets the refusal email learns that the number is already registered. Turnstile and the rate limits make mass probing expensive. A correct-password sign-in on an unconfirmed account answers `403 email_not_verified`, which only tells the password holder something they could find out anyway.

## Newsletter

`POST /api/newsletter/subscribe` starts a Brevo double opt-in: Brevo emails a confirmation link and adds the address to the list only once it is clicked. It sits behind the same Origin check, Turnstile verification (fail closed) and Postgres-backed limiter as the auth routes. A honeypot field, an identical answer for every address, and silent per-email limits (1 email an hour, 3 a day) keep it from revealing who is subscribed or being used to flood someone's inbox. Contract, Brevo setup and the frontend migration: [docs/newsletter-api.md](docs/newsletter-api.md).

`npm run mail:test -- <address> --confirm` sends the real verification email to one address to check inbox placement. It prints only the HTTP status and Brevo's message id.

## The first super admin

There is no HTTP route for this. The person registers and confirms their email first. Then, with that environment's variables loaded:

```
npm run admin:create -- --email <their address>
```

It refuses to run with `NODE_ENV=production` unless `--confirm-production` is passed, and it writes an audit row. After that, the super admin grants other roles through the admin routes. For production, follow [docs/production-checklist.md](docs/production-checklist.md#8-the-first-super-admin).

## Tests

`npm test` runs vitest on an in-process Postgres (PGlite) with every real migration applied, so no test can reach Neon. The setup removes `DATABASE_URL` and `DATABASE_URL_UNPOOLED` from the environment, and the app under test is handed its database directly. The suites cover sign-up and sign-in, enumeration, Turnstile, disposable domains, CSRF, rate limits, roles, verification status, session revocation, the audit trail, the newsletter signup (against a mocked Brevo), the database-roles SQL, and the env and logging rules. They are slowish: each app boots a fresh database and hashes real passwords.

## Schema decisions

Conventions: uuid keys from `gen_random_uuid()` (core Postgres, no extension); `created_at`/`updated_at` timestamptz on every table except `audit_log`; money is integer kobo; statuses are Postgres enums; every FK has an explicit `ON DELETE` and an index with that column leading; free-text columns have length checks because the database is the last line of defence against hostile input. `updated_at` is set by Drizzle on `update()`; raw SQL updates must set it themselves.

- **members** is a profile keyed to the auth user by `user_id` (text, unique), not by reusing the auth id as the primary key. This keeps our uuids independent of whatever id format the auth library uses. The portal loads the member by `user_id` anyway, so it costs no extra query. A foreign key to the auth `user` table (`ON DELETE CASCADE`) was added with the auth tables, so a profile can never outlive or precede its account. No email and no password hash live here. `verification_status` (`unverified` by default, `verified`) records whether an admin has confirmed the matric number. `matric_number` is unique with a check for 10 digits starting `20`. Faculty, department and residential area are plain text (those lists are unconfirmed and enums are painful to change); level and gender are enums.
- **Case-insensitive uniqueness**: instead of `lower()` expression indexes, identity-like text (emails, codes, slugs, references) is stored in one canonical case enforced by a `CHECK`, with a plain unique index. Lookups then use a normal index. The app must normalise before insert and lookup (lower-case emails and slugs, upper-case codes).
- **roles / member_roles**: roles are rows (seeded by migrations `0001` and `0005`, one per admin-dashboard office), a member has none by default. Role grants are plain rows; only a super admin should be allowed to write them (enforce in the API).
- **dues / payments / payment_events**: `payments.member_id` is `SET NULL` on member deletion so the ledger survives account erasure. `UNIQUE(provider, provider_reference)` makes charge creation idempotent; `payment_events` has `UNIQUE(provider, event_id)` so replayed webhooks are ignored (insert first, process only if the insert succeeded). A succeeded payment must have `paid_at` and a receipt reference (check constraint). Kobo is `integer`: max about ₦21 million per row.
- **events / tickets**: `tickets.event_slug` references `events.slug` (as requested), with `ON UPDATE CASCADE` and `ON DELETE RESTRICT`. Ticket codes default in the database to `T-` plus 16 hex characters from `gen_random_uuid()` (about 60 random bits), so a code is never sequential even if the app forgets to set one. One ticket per member per event.
- **gpa_records**: one per member. CGPA and target are `numeric(3,2)` (returned as strings by `pg`). The planner draft is `jsonb`, size-capped to 20 KB because the client supplies it.
- **hostel_requests**: reference defaults to `HR-` plus random hex. A `matched` request must carry the match details.
- **emergency_requests**: reference `EMG-` plus random hex. One `pending` request per member (partial unique index). A decided request must carry its note and time, and only an approved one may carry an amount (check constraints). The audit log records the decision, never the member's circumstances.
- **counseling_threads / counseling_messages / counselors**: anonymous at the database level. A thread has no `member_id`; `member_key` is an HMAC of the member's id (keyed by `AUDIT_HMAC_SECRET`, see `domain/counseling.ts`), so the member can find their own threads but the tables, staff routes and audit log never say who asked. Rotating `AUDIT_HMAC_SECRET` detaches members from their existing threads (Welfare still sees them). A Welfare reply records which staff member posted it. Counselors don't sign in and are never deleted, only marked unavailable.
- **CBT**:
  - Correct answers live in their own table, `cbt_answer_keys`, so no query that lists or draws questions can leak them by accident.
  - `expires_at` is set by the server when the attempt starts and is the only deadline the grader honours.
  - `cbt_attempt_answers` rows are created at start, one per drawn question, so grading never trusts a client-sent question list.
  - One attempt per member per test for single-attempt tests: the attempt carries a copy of the test's `single_attempt` flag kept in sync by a composite foreign key (`ON UPDATE CASCADE`), so it cannot be forged, and a partial unique index uses it. Consequence: switching a test to single-attempt fails if someone already has several attempts on it.
  - A second partial unique index allows only one `in_progress` attempt per member per test, which stops start-spamming.
  - Questions and tests are `RESTRICT` against attempts: retire them, do not delete them.
- **golden_ink**: one submission per email (stored lower-case) and per matric number (stored upper-case). A row is `pending_upload` until the essay is confirmed to be in object storage, then `received`. Files are a child table (`golden_ink_files`); only metadata and the object-storage key are stored, never bytes. Certificates have a random verification code (`GI-` plus 12 hex characters). Routes and R2 setup: [docs/golden-ink-api.md](docs/golden-ink-api.md).
- **audit_log**: append-only, enforced by triggers (migration `0002`) that reject `UPDATE`, `DELETE` and `TRUNCATE` for every role. `actor_member_id` deliberately has no foreign key, because a `SET NULL` would need to update audit rows when a member is deleted. It stores an IP hash only: hash with an HMAC and a server secret, never the raw address. It has no `updated_at`, for the same reason.

## Migrations

- `0000_initial_schema.sql`: generated by drizzle-kit from the schema.
- `0001_seed_roles.sql`: the four role rows (idempotent).
- `0002_audit_log_append_only.sql`: the append-only triggers.
- `0003_auth_tables.sql`: Better Auth's four tables, `rate_limits`, `members.verification_status`, and the foreign key from `members.user_id` to the auth user.
- `0004_portal_features.sql`: `dues_sessions`; `hostel_requests.move_in` and `contact_phone` (nullable only for older rows) and a partial unique index allowing one open request per member; and, by hand, `DELETE` on `cbt_questions` for `mssn_app` where that role exists. On a dev branch with several open hostel requests for one member, the index fails: close the extras first.
- `0007_welfare_emergency_counseling.sql`: `emergency_requests`, `counselors`, `counseling_threads` and `counseling_messages`. New tables only. `mssn_app` gets select, insert and update through the default privileges, which is all these routes use.

The test suite applies every migration to an in-process Postgres on each run. Before migrating a Neon dev branch for the first time, review the SQL and clear any old dev seed rows (see the note under Local setup).
