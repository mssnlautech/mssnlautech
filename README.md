# MSSN LAUTECH

The website and member platform of the Muslim Students' Society of Nigeria, LAUTECH branch. The public site serves students and visitors: news, events, executives, directorates, rentals and the newsletter. The member portal (sign-up, sign-in, profile, and later dues, tests, tickets and hostel requests) serves registered members.

**Status, in short:** the site is live at https://mssnlautech.org. The frontend runs on Netlify and the backend on Render. The member portal is switched off for launch and is still to be finished. Details in [Status](#status).

## Architecture

```mermaid
flowchart LR
  B[Browser] -->|pages and /api/*| F["Next.js frontend<br/>proxy.ts on /api/*"]
  F -->|"/api/* + X-Mssn-Proxy-Secret<br/>+ one X-Forwarded-For"| A[Fastify backend]
  F -.->|server-side GET /api/me| A
  A --> D[("Postgres on Neon")]
  A --> E["Brevo<br/>email and newsletter"]
  A --> T["Cloudflare Turnstile<br/>token check"]
  B -.->|Turnstile widget| T
```

The browser only ever talks to the frontend's own origin. The frontend's `proxy.ts` forwards every `/api/*` request to the backend. On the way it adds a shared secret header, and it sets `X-Forwarded-For` to exactly one address: the real client address derived at the proxy, taken from the last `X-Forwarded-For` entry the host appends. The backend refuses every request without the secret except its health check, and it trusts the forwarded address only on requests that carried the secret. Because of that, the backend can have a public URL without anyone being able to call it directly with a made-up address to get around the per-IP rate limits. Server components that need the signed-in member call the backend's `GET /api/me` directly, with the same secret and address.

## Repo layout

| Path | What it is |
| --- | --- |
| `frontend/` | The Next.js app: public site, member portal pages, MSSN Press, and the `/api` proxy. See [frontend/README.md](frontend/README.md). |
| `backend/` | The Fastify API: auth, newsletter, rate limits, audit log, database schema and migrations. See [backend/README.md](backend/README.md). |
| `backend/docs/` | API contracts, the database roles runbook, the production checklist and other design notes. |
| `frontend/docs/` | Design reference notes. |
| `.github/workflows/` | CI: the quality checks (typecheck, lint, test, build) and the security workflow (secret scanning and dependency audits). |

The two folders are independent npm projects, each with its own `package.json` and lockfile. There are no workspaces. The frontend never imports from `backend/` and never holds database credentials.

## Tech stack

| Area | Choice |
| --- | --- |
| Frontend | Next.js 16 (App Router), React 19, Tailwind CSS 4, MDX for press posts |
| Backend | Fastify 5, Drizzle ORM, Better Auth (email and password), pino logging |
| Validation | zod, on both sides (the backend's checks are the ones that count) |
| Database | Postgres on Neon. Tests use PGlite, an in-process Postgres. |
| Tests | Vitest in both projects, plus Node's built-in test runner for the press content checks |
| Email | Brevo (transactional email and the newsletter's double opt-in) |
| Bot protection | Cloudflare Turnstile, plus a honeypot field on the newsletter form |
| Hosting | Backend on Render, frontend on Netlify, database on Neon, DNS on Namecheap |

## Getting started locally

### Prerequisites

- Node.js 22.12 or newer. The backend declares `"node": ">=22.12"` in `backend/package.json`. There is no `.nvmrc`. The commands below were checked with Node 24.
- npm (comes with Node).
- For the backend: a Neon project with a **development branch** of its own. Never point local development at the production branch.

### Install

```
cd backend  && npm ci
cd frontend && npm ci
```

### Environment files

Each project has a `.env.example` listing every variable with a comment. Copy it to `.env.local` and fill it in. `.env*` files are git-ignored except `.env.example`; never commit real values.

Backend (`backend/.env.example`):

| Variable | What it is for |
| --- | --- |
| `NODE_ENV`, `PORT`, `LOG_LEVEL` | Runtime mode, port (default 10000) and log level. |
| `DATABASE_URL` | Pooled Neon connection string, used by the running API. |
| `DATABASE_URL_UNPOOLED` | Direct Neon connection string, used only by drizzle-kit for migrations. |
| `CORS_ALLOWED_ORIGINS` | Exact origins allowed to call the API cross-origin. Leave empty: the browser goes through the frontend proxy. |
| `TRUST_PROXY` | How many proxy hops to trust for the client address. `false` locally; must be set in production. |
| `COOKIE_SECRET` | Optional, for signed cookies (none are used yet). |
| `BACKEND_PROXY_SECRET` | Shared secret the frontend proxy sends. Optional locally, required in production. |
| `BETTER_AUTH_SECRET` | Signs sessions and email links. |
| `AUDIT_HMAC_SECRET` | Key for hashing client addresses in the audit log and rate-limit keys. |
| `APP_URL`, `TRUSTED_ORIGINS` | The site's public origin, and the origins allowed to make state-changing requests. |
| `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile secret, checked on sign-up, password reset and newsletter signups. |
| `BREVO_API_KEY`, `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME`, `MAIL_REPLY_TO_ADDRESS` | Brevo email: key, sender, optional Reply-To. |
| `BREVO_LIST_ID`, `BREVO_DOI_TEMPLATE_ID`, `NEWSLETTER_CONFIRM_REDIRECT_URL` | The newsletter list, the double opt-in template, and the page the confirmation link lands on. |
| `ALLOW_SEED` | Must be `true` for the dev seed to run. Never set in production. |

Frontend (`frontend/.env.example`):

| Variable | What it is for |
| --- | --- |
| `BACKEND_URL` | Where the proxy forwards `/api/*`. Locally `http://localhost:10000`. Server-side only. |
| `BACKEND_PROXY_SECRET` | Must equal the backend's value, or be empty on both sides locally. Server-side only. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Turnstile site key (public). Cloudflare publishes always-pass test keys for local use. |
| `NEXT_PUBLIC_FEATURE_MEMBER_PORTAL` | `true` turns on sign-in, sign-up and `/portal`. Off in production builds unless set. Read at build time. |

All backend variables are validated at start-up. A bad or missing value stops the server with a message that names the variable, never its value.

### Database and migrations

1. In the Neon console, create a development branch and copy its pooled and direct connection strings into `DATABASE_URL` and `DATABASE_URL_UNPOOLED` in `backend/.env.local`.
2. `cd backend && npm run db:migrate` applies the migrations.
3. Optional: `ALLOW_SEED=true npm run db:seed` loads fake development data. It refuses to run in production, and it is safe to run twice.

Change the schema by editing `backend/src/db/schema/`, running `npm run db:generate`, reading the generated SQL, and committing it. Never edit a migration that has been applied anywhere.

### Run it

In two terminals:

```
cd backend  && npm run dev    # http://localhost:10000  (GET /health, GET /ready)
cd frontend && npm run dev    # http://localhost:3000
```

For the two to work together locally, set in `backend/.env.local`: `APP_URL` and `TRUSTED_ORIGINS` to `http://localhost:3000`, and Cloudflare's always-pass Turnstile test secret. Set in `frontend/.env.local`: `BACKEND_URL=http://localhost:10000`, the matching test site key, and the same `BACKEND_PROXY_SECRET` as the backend (or leave it empty on both).

### Checks

Run these in each project before opening a pull request:

| Command | Backend | Frontend |
| --- | --- | --- |
| `npm run typecheck` | `tsc --noEmit` | generates route types, then `tsc --noEmit` |
| `npm run lint` | ESLint | ESLint |
| `npm test` | Vitest on an in-process Postgres (no Neon needed) | Vitest, then the press content checks |
| `npm run build` | bundles `dist/server.js` with tsup | runs the press content check, then `next build` |

`npm start` runs the build output in each project.

### Local gotchas

- **`next dev` rewrites `frontend/AGENTS.md`** when it starts. Don't commit that change by accident.
- **Run `npm run typecheck`, not plain `tsc`, in the frontend.** Route types like `PageProps` only exist after `next typegen` (or a build), so a bare `tsc` reports errors that aren't real.
- **`npm ci` warns about an install script** (`unrs-resolver`) not yet approved. It is harmless for development.
- **Every `/api` call answers 403** if the backend and frontend `BACKEND_PROXY_SECRET` values differ. **A `503` from the proxy** means `BACKEND_URL` is missing, or a production build is running without the secret.
- **Migration `0003` fails on a dev branch seeded by an older seed** (its `members` rows point at users that don't exist). On a dev branch only, run `truncate members cascade;` in the Neon SQL editor, then migrate and seed again.
- **`/ready` answers 503** when the database can't be reached. `/health` never touches the database.
- **Backend test runs are slowish.** Each app under test starts a fresh in-process database and hashes real passwords.

## Security model

A summary. The detail is in [backend/README.md](backend/README.md) and [backend/docs](#documentation).

- **Restricted database roles.** Two roles replace the owner role. A migrator role owns the schema and runs migrations over the direct connection. A limited app role is used at runtime: row access only, table by table, with insert and select only on the audit log, and no DDL. See [db-roles.md](backend/docs/db-roles.md).
- **Session cookie.**
  - Set by the backend and never read or stored by frontend code.
  - In production it is `__Host-` prefixed, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/` and has no `Domain`.
  - Sessions last 7 days and slide forward at most once a day.
  - Changing or resetting a password signs out the other sessions.
- **Proxy secret.** Every backend request except `/health` must carry the shared secret, compared in constant time. The client address is believed only behind it, and the frontend derives it once at the proxy. Requests whose address can't be derived fail closed.
- **Rate limits.**
  - Stored in Postgres, so they survive restarts and are shared across instances.
  - Keyed by an HMAC of the address or email, so no raw address or email is stored.
  - Blocks grow with repeated abuse but are always capped and temporary.
- **Audit log.**
  - Append-only: the app role can't change it, and database triggers reject updates and deletes.
  - It records sign-ins, password changes, role and verification changes, and session revokes.
  - Client addresses are stored only as an HMAC.
- **Public forms.**
  - Turnstile on sign-up, password reset and newsletter signups. It fails closed if Cloudflare can't be reached.
  - The newsletter form also has a honeypot field.
  - Responses don't reveal whether an email address has an account.
- **CI.** Secret scanning over the full git history, a dependency audit that blocks on high or critical advisories in runtime dependencies, and typecheck, lint, tests and build in both projects.

## CI and quality gates

There are three workflows. [`.github/workflows/netlify-deploy.yml`](.github/workflows/netlify-deploy.yml) deploys the frontend (see [Deployment](#deployment)). [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs the quality checks on pull requests and on pushes to `main`, but only when something under `backend/` or `frontend/` (or the workflow itself) changed. [`.github/workflows/security.yml`](.github/workflows/security.yml) runs on every pull request into `main` and every push to `main`. Neither of those two uses secrets. All three have read-only access to the repository.

| Job | What it does | Blocks a merge? |
| --- | --- | --- |
| Backend checks | `npm ci`, typecheck, lint, tests (on PGlite, no database service) and build in `backend/`, on Node 22. | Yes |
| Frontend checks | `npm ci`, typecheck, lint, tests and build in `frontend/` (the build runs the press content check first), on Node 22. | Yes |
| Gitleaks Secret Detection | Downloads a pinned Gitleaks release, checks its SHA-256, and scans the full git history. Any finding fails the job; values are redacted in the log. | Yes |
| SCA & Package Audit | `npm audit --omit=dev --audit-level=high` in `backend/` and `frontend/`. A high or critical advisory in a runtime dependency fails it. | Yes |
| Dev Dependency Audit (report only) | A full `npm audit` in both projects, written to the job summary. Never fails. | No |

Every job that ran must be green before a pull request is merged. The repository's plan doesn't offer branch protection, so this is a team rule, not something GitHub enforces.

## Deployment

The production setup is below, as an outline. The step-by-step checklist, including the checks to run after the first deploy, is [backend/docs/production-checklist.md](backend/docs/production-checklist.md). What is done and what is pending is listed under [Status](#status).

1. **Database (Neon).**
   - Apply the migrations.
   - Set up the migrator and app roles with [db-roles.sql](backend/docs/db-roles.sql), and check them with [db-roles-verify.sql](backend/docs/db-roles-verify.sql).
   - Use the pooled URL for the app role and the direct URL for the migrator role.
2. **Backend (Render web service).**
   - Root directory `backend`, Node 22.
   - Build `npm ci && npm run build`, start `npm start`, pre-deploy `npm run db:migrate`, health check `/health`.
   - Set every backend variable listed above. `NODE_ENV=production` requires `BACKEND_PROXY_SECRET`, `TRUST_PROXY`, https origins and a real Turnstile secret.
3. **Frontend (Netlify, deployed from GitHub Actions).**
   - Netlify's Git integration needs a paid plan for private organisation repositories, so [`.github/workflows/netlify-deploy.yml`](.github/workflows/netlify-deploy.yml) deploys with the Netlify CLI instead.
   - It runs on every push to `main` that touches `frontend/` (or the workflow), and by hand from the Actions tab for a redeploy. Pull requests get no deploy previews.
   - It runs lint, typecheck, tests and the press content check first, and deploys nothing if one fails. Then `netlify deploy --prod --context production` builds with `frontend/netlify.toml` (the Next.js runtime) and publishes. A smoke test checks the home page answers 200 and that the newsletter form is enabled.
   - GitHub holds only `NETLIFY_AUTH_TOKEN` and `NETLIFY_SITE_ID` as repository secrets. The site's variables live in Netlify: `BACKEND_URL` and `BACKEND_PROXY_SECRET` for the production context only, plus `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and the feature flag. Never put `BACKEND_PROXY_SECRET` in GitHub.
4. **DNS (Namecheap).** The domain stays at Namecheap and points at Netlify: an A record for the apex `mssnlautech.org` and a CNAME for `www`, which redirects to the apex.
   - Leave the Brevo records (domain authentication for email) and the `event` subdomain as they are.
   - If the domain is ever put behind Cloudflare's proxy, the client-address logic in `frontend/lib/backend-headers.ts` must be revisited first.
5. **After the first deploy.** Run the forged-header test from the checklist, confirm `TRUST_PROXY`, and create the first super admin with `npm run admin:create`.

## Status

| Item | State |
| --- | --- |
| Backend on Render | Live. |
| Frontend on Netlify | Live at https://mssnlautech.org, deployed from GitHub Actions (`netlify-deploy.yml`) on every push to `main` that touches `frontend/`. |
| DNS on Namecheap | Live. An A record for the apex and a CNAME for `www` point at Netlify. The Brevo records and the `event` subdomain are unchanged. |
| Database roles | Reported as applied to the production Neon database. This can't be checked from the repo; run `db-roles-verify.sql` to confirm. |
| `TRUST_PROXY` hop count | A starting value (4) is suggested in the checklist. It needs confirming with the forged-header test after the first deploy. |
| Member portal | Switched off for launch (`NEXT_PUBLIC_FEATURE_MEMBER_PORTAL`) and still to be finished. Sign-up confirmation and reset links point at portal pages, so it must be on before anyone can register. |
| Portal features | Dues and payments, CBT, event tickets, GPA and hostel requests show sample data. The backend has no routes for them yet. |
| Profile | There is no endpoint to update a member's profile, and `GET /api/me` doesn't return the email address. |
| Brevo | Checking the daily sending limit against launch traffic is an open item in the production checklist. |
| Content | Rental terms and photos are placeholders (placeholder terms are hidden on the page). Several content files are marked SAMPLE for the exec team to confirm. |

### To do

- **Render Starter plan.** Move the backend service to Render's Starter plan, so it doesn't sleep when idle and the first request after a quiet spell isn't slow.
- **Member portal and the first super admin.** Finish the portal, switch it on, and create the first super admin with `npm run admin:create` (the person registers and confirms their email first). See the [production checklist](backend/docs/production-checklist.md#8-the-first-super-admin).
- **Required CI checks.** Mark the CI and security jobs as required checks. This needs branch protection, which the repository's current plan doesn't offer; it needs GitHub Team.
- **CI path filters.** `ci.yml` only runs when `backend/` or `frontend/` changes, so a pull request that touches neither never gets those jobs. Fix that before making them required, or a docs-only pull request would wait on them forever.

## Contributing

- **Branches.** Work on a feature branch and open a pull request into `main` instead of pushing to `main`.
- **Commit messages.** Short, plain, imperative, lower-case, prefixed with `feat:`, `fix:` or `chore:`. For example, `fix: show the salawat symbol without changing line height`. No tool or AI attribution lines.
- **Before opening a pull request.** In each project you changed, run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`. Say in the pull request what you ran.
- **Secrets.** Never commit real values, connection strings or keys. Only `.env.example` files with placeholders are committed.
- **Reporting a security issue.** Email mssnlautech01@gmail.com. Don't open a public issue for a security problem.

## Documentation

| Document | What it covers |
| --- | --- |
| [frontend/README.md](frontend/README.md) | Routes, where content is edited, the press content check, env vars, feature flags and the `/api` proxy. |
| [frontend/docs/DESIGN_REFERENCE.md](frontend/docs/DESIGN_REFERENCE.md) | Design reference notes drawn from another MSSN branch's website: ideas to consider, not rules. |
| [backend/README.md](backend/README.md) | Backend structure, routes, env validation, migrations, the seed, tests and the first super admin. |
| [backend/docs/auth-api.md](backend/docs/auth-api.md) | The auth API contract: endpoints, errors, cookies, CSRF, rate limits and the frontend setup. |
| [backend/docs/newsletter-api.md](backend/docs/newsletter-api.md) | The newsletter endpoint, its responses, Brevo double opt-in setup and the form's requirements. |
| [backend/docs/production-checklist.md](backend/docs/production-checklist.md) | Everything to do before production traffic, including the client address and `TRUST_PROXY` checks. |
| [backend/docs/db-roles.md](backend/docs/db-roles.md) | The database roles runbook: what each role may do, setup, verification, rollback and password rotation. |
| [backend/docs/db-roles.sql](backend/docs/db-roles.sql) | Creates the migrator and app roles and sets their privileges. |
| [backend/docs/db-roles-verify.sql](backend/docs/db-roles-verify.sql) | Read-only checks that the roles are set up correctly. |
| [backend/docs/db-roles-rollback.sql](backend/docs/db-roles-rollback.sql) | Undoes the roles setup. |
| [backend/docs/matric-conflicts.md](backend/docs/matric-conflicts.md) | The plan for when two people claim the same matric number. |

## Ownership and license

All rights reserved. Copyright MSSN LAUTECH.

No license is granted for now. The exec team may choose a license later. The Clash Display font in `frontend/app/fonts/` is under its own license (see `ClashDisplay-LICENSE.txt` there), which forbids redistributing the font file.
