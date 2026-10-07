# Project notes

## Layout
- `frontend/` is the Next.js app. Read `frontend/AGENTS.md` before touching anything Next-specific: this Next version has breaking changes.
- `backend/` is the Fastify API (Drizzle, Postgres on Neon).
- Each folder is an independent package with its own lockfile (no workspaces) and deploys as its own Render service. The frontend never imports from `backend/` and never holds database credentials.
- Details and Render settings: `README.md` and `backend/README.md`.

## Git
- Never work on `main`. Use a feature branch.
- Never push and never open a PR unless asked.
- Commit messages: lowercase, short, human sounding, `feat:` or `chore:` prefix, no scopes.
- No `Co-Authored-By` or `Claude-Session` lines, and no mention of AI or Claude anywhere (commits, code, comments, docs).

## Security
- Never print, log or commit secrets. Only `.env.example` with fake placeholders is committed.
- Assume hostile input everywhere. All validation and all data access live in `backend/`; frontend zod schemas are for form feedback only and are never trusted.
- Parameterised queries only (Drizzle). Never build SQL from strings.
- Never log PII or tokens (emails, passwords, cookies, auth headers, reset or verification tokens).
- Errors returned to clients must not leak stack traces or internals.
