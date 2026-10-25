# MSSN LAUTECH

Website and member platform for the Muslim Students' Society of Nigeria, LAUTECH branch. Two independent projects live in this repo: the frontend deploys to **Vercel**, the backend to **Render**. There are no npm workspaces: each folder has its own `package.json` and lockfile.

| Folder | What it is |
| --- | --- |
| [frontend/](frontend/) | The Next.js app: public site, member portal UI, press, events. Holds no database credentials and never imports from `backend/`. See [frontend/README.md](frontend/README.md). |
| [backend/](backend/) | Standalone API (Fastify, Drizzle, Postgres on Neon). All data access and business logic live here. See [backend/README.md](backend/README.md). |

The frontend's zod schemas exist for form feedback only. The backend validates everything again and trusts nothing it is sent.

The browser only ever talks to the frontend's origin. The frontend's `proxy.ts` forwards `/api/*` to the backend's public URL with a shared secret (`BACKEND_PROXY_SECRET`); the backend refuses every request without it except `/health`. Details: [frontend/README.md](frontend/README.md#how-it-talks-to-the-backend).

## Backend on Render

A Node web service. Set `NODE_VERSION` to `22`.

| Setting | Value |
| --- | --- |
| Root directory | `backend` |
| Build command | `npm ci && npm run build` |
| Start command | `npm start` |
| Pre-deploy command | `npm run db:migrate` |
| Health check path | `/health` |

Environment variable names (set values in the Render dashboard, never in the repo):

- `NODE_ENV` (`production`)
- `DATABASE_URL` (pooled Neon URL, used by the running API)
- `DATABASE_URL_UNPOOLED` (direct Neon URL, used only by the pre-deploy migration)
- `CORS_ALLOWED_ORIGINS`
- `TRUST_PROXY`
- `COOKIE_SECRET` (optional until signed cookies are used)
- `BETTER_AUTH_SECRET`
- `AUDIT_HMAC_SECRET`
- `APP_URL`
- `TRUSTED_ORIGINS`
- `TURNSTILE_SECRET_KEY`
- `BREVO_API_KEY`
- `MAIL_FROM_ADDRESS`
- `MAIL_FROM_NAME`
- `BACKEND_PROXY_SECRET` (same value as on the frontend)
- `MAIL_REPLY_TO_ADDRESS` (optional)
- `BREVO_LIST_ID`
- `BREVO_DOI_TEMPLATE_ID`
- `NEWSLETTER_CONFIRM_REDIRECT_URL`
- `LOG_LEVEL` (optional)

`PORT` is provided by Render.

## Frontend on Vercel

| Setting | Value |
| --- | --- |
| Root Directory | `frontend` |
| Framework preset | Next.js (build and output settings left at their defaults) |

Environment variable names (values in the Vercel dashboard, never in the repo):

- `BACKEND_URL`: the backend's public Render URL. **Production environment only.**
- `BACKEND_PROXY_SECRET`: the same value as on Render; server-side only, never `NEXT_PUBLIC_`. **Production environment only**, so preview deployments cannot call the production API.
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY`
- `NEXT_PUBLIC_FEATURE_MEMBER_PORTAL` (`true` opens sign-in, sign-up and the portal)
- `NEXT_PUBLIC_COMING_SOON` (`false` shows the real home page)

`NEXT_PUBLIC_*` values are read at build time and baked into the output. Changing one in the dashboard has no effect until the frontend is rebuilt and redeployed. The frontend no longer uses `BREVO_API_KEY` or `BREVO_LIST_ID`; delete them from Vercel if they are still there.

### Build dependencies

On Render, `npm ci` skips `devDependencies` when `NODE_ENV=production` is set during the build, so the backend keeps its build and migration tools (`tsup`, `drizzle-kit`) in `dependencies`. Vercel installs the frontend's `devDependencies` (TypeScript, Tailwind) as part of its build.

## Working locally

Run both, each in its own terminal:

```
cd backend  && npm ci && npm run dev   # http://localhost:10000
cd frontend && npm ci && npm run dev   # http://localhost:3000
```

- `frontend/.env.local`: `BACKEND_URL=http://localhost:10000`.
- `BACKEND_PROXY_SECRET` must be **the same value in both** `.env.local` files, or empty in both (the backend then skips the check). Different values make every `/api` call answer 403.
- `backend/.env.local`: `APP_URL` and `TRUSTED_ORIGINS` set to `http://localhost:3000`.
- Turnstile: Cloudflare's always-pass test site key on the frontend, and the matching test secret on the backend.

Backend setup (Neon dev branch, migrations, seed) is in [backend/README.md](backend/README.md). Frontend details are in [frontend/README.md](frontend/README.md).

## Before going live

1. Backend: everything in [backend/docs/production-checklist.md](backend/docs/production-checklist.md), including the database roles.
2. Vercel: Root Directory `frontend`. `BACKEND_URL` and `BACKEND_PROXY_SECRET` set for **Production only**, not Preview.
3. `NEXT_PUBLIC_FEATURE_MEMBER_PORTAL=true` before anyone can sign up. Otherwise the confirmation and reset links in the backend's emails land on a 404.
4. After the first deploy, run the forged `X-Forwarded-For` test **through the site's proxy**, as described in [backend/docs/production-checklist.md](backend/docs/production-checklist.md#6-after-the-first-deploy). The backend must log your real IP, not the forged one.
