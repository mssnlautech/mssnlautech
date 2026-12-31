<div align="center">

# MSSN LAUTECH

**The website and member platform of the Muslim Students' Society of Nigeria, LAUTECH Branch, Ogbomoso.**

[Website](https://mssnlautech.org) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Documentation](#documentation)

[![CI](https://github.com/mssnlautech/mssnlautech/actions/workflows/ci.yml/badge.svg)](https://github.com/mssnlautech/mssnlautech/actions/workflows/ci.yml)
[![Security](https://github.com/mssnlautech/mssnlautech/actions/workflows/security.yml/badge.svg)](https://github.com/mssnlautech/mssnlautech/actions/workflows/security.yml)
[![Server Deploy](https://github.com/mssnlautech/mssnlautech/actions/workflows/server-deploy.yml/badge.svg)](https://github.com/mssnlautech/mssnlautech/actions/workflows/server-deploy.yml)

</div>

---

## About

This repository holds everything behind [mssnlautech.org](https://mssnlautech.org): the public website for students and visitors, the member portal, and the tools the executives use to run the society's programmes. It is built and maintained by the society's ICT and Media team.

| Area | What it offers | Status |
| --- | --- | --- |
| **Public site** | News and articles (MSSN Press), events and weekly programmes, the executives and directorates, rentals, FAQ, and the newsletter | Live |
| **Programmes** | Golden Ink essay competition (entries and certificate checks); Dawrah attendance, exam results and verifiable certificates | Live |
| **Member portal** | Registration and verification, dues and receipts, CBT practice tests, event tickets, a GPA calculator and the Studia course library | Preview, open to testers |
| **Organizer tools** | Member verification, dues sessions, CBT question banks, events and ticket check-in, library review, Dawrah and Golden Ink administration | Live for staff |

## Architecture

```mermaid
flowchart LR
  V[Visitor] -->|HTTPS| C[Caddy]
  subgraph S[Our server]
    C --> F[Next.js frontend]
    F -->|"/api/* + proxy secret"| A[Fastify API]
  end
  A --> D[(Neon Postgres)]
  A --> R[Cloudflare R2<br/>files]
  A --> B[Brevo<br/>email and newsletter]
  A --> T[Cloudflare Turnstile<br/>bot checks]
  A --> P[Paystack<br/>payments]
```

- **One origin.** The browser only talks to the site itself. The frontend forwards `/api/*` to the API with a shared secret and exactly one client address, so the API can't be reached directly with a forged address.
- **One server.** Caddy (HTTPS), the frontend and the API run on a single Ubuntu server. A capped copy of the site, [staging](#environments), runs next to production on the same server.
- **Managed services** for what shouldn't live on a server: the database (Neon), files (R2), email (Brevo), bot protection (Turnstile) and payments (Paystack).

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | [Next.js](https://nextjs.org) 16 (App Router), React 19, Tailwind CSS 4, MDX |
| Backend | [Fastify](https://fastify.dev) 5, [Drizzle ORM](https://orm.drizzle.team), [Better Auth](https://www.better-auth.com), pino |
| Database | PostgreSQL on [Neon](https://neon.tech); PGlite (in-process Postgres) for tests |
| Validation | zod, on both sides (the API's checks are the ones that count) |
| Testing | Vitest, plus Node's test runner for the content checks |
| Infrastructure | Ubuntu 24.04, Caddy, systemd, GitHub Actions |

## Repository structure

```text
.
├── frontend/            Next.js app: public site, portal, organizer tools, the /api proxy
├── backend/             Fastify API: auth, programmes, portal, database schema and migrations
│   └── docs/            API contracts, database roles runbook, production checklist
├── deploy/server/       Server setup, deploy script, systemd services and Caddy config
├── .github/workflows/   CI, security scanning and deployment
├── CONTRIBUTING.md      Branches, reviews, releases and hotfixes
└── SECURITY.md          How to report a vulnerability
```

`frontend/` and `backend/` are independent npm projects, each with its own lockfile. The frontend never imports from the backend and never holds database credentials.

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org) 22.12 or newer, with npm
- For the full setup only: a [Neon](https://neon.tech) development branch of your own (never production)

### Quick start: the demo, no database needed

The demo runs the real API on an in-memory database, with sample accounts and data. Nothing is kept when it stops.

```bash
cd backend && npm ci && npm run demo            # API on http://localhost:10000
```

```bash
cd frontend && npm ci && npm run dev              # site on http://localhost:3000
```

The frontend finds the demo API through `BACKEND_URL=http://localhost:10000` in `frontend/.env.local` (copy `frontend/.env.example` to start).

Sign in at <http://localhost:3000/login> with one of the accounts the demo prints. The first `npm run dev` downloads the site's font from Fontshare (its licence doesn't allow it in the repository).

### Full setup

To work against a real Postgres database, migrations and the dev seed included, follow [backend/README.md](backend/README.md#local-setup) and [frontend/README.md](frontend/README.md#running-it-with-the-backend-locally). Each project has a `.env.example` that lists and explains every variable. The API checks them at start-up and names any that are missing or wrong.

### Quality checks

Run in each project you change, before opening a pull request. CI runs the same.

```bash
npm run typecheck && npm run lint && npm test && npm run build
```

## Development workflow

Work happens on short-lived branches from `staging`. Every change goes through a pull request with passing checks and another admin's approval. `staging` deploys to the test site; a release pull request from `staging` into `main` takes it to production. Hotfixes branch from `main`. The details, including commit-message style, are in **[CONTRIBUTING.md](CONTRIBUTING.md)**.

```text
feat/… ──PR──► staging ──deploy──► staging.mssnlautech.org
                  │
                  └──release PR──► main ──approved deploy──► mssnlautech.org
```

## Environments

| Environment | Branch | URL | Data | Deploys |
| --- | --- | --- | --- | --- |
| Production | `main` | [mssnlautech.org](https://mssnlautech.org) | Real | On merge, once an admin approves |
| Staging | `staging` | [staging.mssnlautech.org](https://staging.mssnlautech.org) | Demo only | On merge |
| Local | any | `localhost:3000` | Demo or your dev branch | — |

Every deploy builds and checks both halves on GitHub Actions, uploads one release to the server and switches to it. If the new release doesn't come up healthy, the server goes back to the previous one by itself. Server setup, operations and rollback: [deploy/server/README.md](deploy/server/README.md).

## Security

- **Least-privilege database roles:** the app's role can read and write rows but not change the schema, and the audit log is append-only ([db-roles.md](backend/docs/db-roles.md)).
- **Sessions** are `__Host-` cookies (`HttpOnly`, `Secure`, `SameSite=Lax`), set and read only by the API.
- **Abuse protection:** rate limits stored in Postgres and keyed by HMACs (no raw addresses or emails), Turnstile on public forms, and responses that don't reveal whether an account exists.
- **Secrets stay out of the repository:** production settings live only on the server. CI scans the full git history for secrets and blocks merges on high or critical advisories in runtime dependencies.

Found a vulnerability? Please don't open an issue. See [SECURITY.md](SECURITY.md).

## Documentation

| Document | Covers |
| --- | --- |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Branches, pull requests, reviews, releases, hotfixes and rollbacks |
| [frontend/README.md](frontend/README.md) | Routes, where content is edited, the press content check, feature flags, the `/api` proxy |
| [backend/README.md](backend/README.md) | Structure, routes, environment validation, migrations, tests, the first super admin |
| [deploy/server/README.md](deploy/server/README.md) | The server, deploys, staging, everyday operations and recovery |
| [backend/docs/auth-api.md](backend/docs/auth-api.md) | Auth endpoints, errors, cookies, CSRF and rate limits |
| [backend/docs/portal-api.md](backend/docs/portal-api.md) | Member portal endpoints: dues, payments, CBT, tickets, GPA, hostel, emergency help, counseling |
| [backend/docs/golden-ink-api.md](backend/docs/golden-ink-api.md) · [library-api.md](backend/docs/library-api.md) · [newsletter-api.md](backend/docs/newsletter-api.md) | The Golden Ink, library and newsletter APIs |
| [backend/docs/db-roles.md](backend/docs/db-roles.md) | Database roles: setup, verification, rollback, password rotation |
| [backend/docs/production-checklist.md](backend/docs/production-checklist.md) | What must be true before production traffic |

## License

Copyright © MSSN LAUTECH. All rights reserved. The source is public for transparency and review; no license to reuse it is granted.

The Clash Display typeface belongs to Indian Type Foundry and is used under its own [licence](frontend/app/fonts/ClashDisplay-LICENSE.txt). It isn't part of this repository.
