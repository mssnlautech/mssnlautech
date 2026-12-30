# Contributing

How a change gets from your laptop to mssnlautech.org. In short: **branch from `staging`, open a
pull request into `staging`, get it approved, try it on staging.mssnlautech.org, then release
`staging` into `main`.**

## The branches

| Branch | What it is | Deploys to |
| --- | --- | --- |
| `main` | Production. Only releases and hotfixes go in. | mssnlautech.org, after an admin approves the deploy |
| `staging` | What is being tested before the next release. | staging.mssnlautech.org, straight away |
| `feat/…`, `fix/…`, `chore/…`, `docs/…` | Your work, branched from `staging`. | nowhere (CI only) |
| `hotfix/…` | An urgent fix, branched from `main`. | production, through a pull request into `main` |

Nobody pushes to `main` or `staging` directly, admins included: every change is a pull request, and
the branch rules refuse anything else (and force pushes, and deleting either branch).

## Making a change

1. **Branch from staging:** `git switch staging && git pull && git switch -c feat/short-name`.
2. **Work locally.** `cd backend && npm run demo` runs the real API on an in-memory database with
   demo accounts; `cd frontend && npm run dev` runs the site against it (see `backend/scripts/demo.ts`).
   Before pushing, run what CI runs in each half you touched: `npm run lint`, `npm run typecheck`,
   `npm test`, `npm run build`.
3. **Open a pull request into `staging`.** Say what changed and why, and how to try it on staging.
   Keep it to one change; smaller pull requests get reviewed sooner.
4. **Checks and review.** CI ("Backend checks", "Frontend checks", the secret scan) must pass, and
   **another admin** must approve. You can't approve your own pull request. A new push after an
   approval needs a fresh one.
5. **Merge.** Staging deploys in about 8 minutes (Actions → Server Deploy).
6. **Try it on staging.mssnlautech.org**, on a phone too. It has demo data only (logins in
   [deploy/server/README.md](deploy/server/README.md#staging)). Emails aren't sent there; an admin
   can read a confirmation link from the log.

## Releasing to production

1. Open a pull request from **`staging` into `main`**, titled like "Release 2027-01-10", listing
   the pull requests it brings. CI's "Release source" check fails any pull request into `main`
   that doesn't come from `staging` or a `hotfix/…` branch.
2. Another admin approves it. Merge it with **"Create a merge commit"** (not squash), so `staging`
   and `main` keep the same history.
3. **Database migrations:** if the release has any (new files in `backend/src/db/migrations`),
   an admin applies them to production by hand now, before the deploy (`npm run db:migrate` in
   `backend/`, with the production migrator URL). Staging already ran them. Write migrations so the
   old code still works with the new schema: add first, remove in a later release.
4. **Approve the deploy:** Actions → Server Deploy → the waiting run → Review deployments →
   `production` → Approve. Any admin can. About 8 minutes later it is live; the run checks the
   home page.

## Hotfixes

For something broken on production that can't wait for the next release:

1. `git switch main && git pull && git switch -c hotfix/short-name`, fix, push.
2. Pull request into `main`, approval, merge, approve the deploy (as above).
3. Bring the fix back into staging: a pull request from `main` into `staging`, so the next release
   doesn't undo it.

## Going back

- **The deploy itself failed:** nothing to do. The server stays on (or goes back to) the previous
  release by itself, and the failed run prints the logs.
- **It deployed but something is wrong:** on the server, `sudo mssn-deploy --rollback` (production)
  or `sudo mssn-deploy --staging --rollback`. Then revert the change with a pull request
  (GitHub's "Revert" button on the merged pull request), so the next deploy doesn't bring it back.
- A migration can't be rolled back this way: fix forward with a new migration.

## Commit messages

Short, plain, imperative and lower-case, with a prefix: `feat:`, `fix:`, `chore:`, `docs:` or
`test:`, and the area in brackets when it helps. For example:
`fix(dawrah): show the days attended on one-day certificates`. No tool or AI attribution lines.

## Rules that always apply

- **No real people's data outside production.** Not on staging, not in tests, not in screenshots in
  pull requests: invent names, emails and matric numbers. The repository is public.
- **No secrets in the repository or in GitHub.** The backend's settings live only on the server
  (`/etc/mssn/`). The only GitHub secret is the deploy key. Public values (the Turnstile site key)
  are GitHub variables.
- Production database changes, settings and DNS are changed by admins only, and only on purpose.
- **Security problems** go to mssnlautech01@gmail.com, never to a public issue or pull request.
