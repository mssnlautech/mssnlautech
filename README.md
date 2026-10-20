# MSSN LAUTECH

Website and member platform for the Muslim Students' Society of Nigeria, LAUTECH branch. Two independent projects live in this repo and deploy as two separate Render services. There are no npm workspaces: each folder has its own `package.json` and lockfile.

| Folder | What it is |
| --- | --- |
| [frontend/](frontend/) | The Next.js app: public site, member portal UI, press, events. Holds no database credentials and never imports from `backend/`. |
| [backend/](backend/) | Standalone API (Fastify, Drizzle, Postgres on Neon). All data access and business logic live here. See [backend/README.md](backend/README.md). |

The frontend's zod schemas exist for form feedback only. The backend validates everything again and trusts nothing it is sent.

## Render settings

Both are Node web services. Set `NODE_VERSION` to `22` on each.

### backend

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

### frontend

| Setting | Value |
| --- | --- |
| Root directory | `frontend` |
| Build command | `npm ci && npm run build` |
| Start command | `npm start` |

Environment variable names:

- `BREVO_API_KEY`
- `BREVO_LIST_ID`
- `NEXT_PUBLIC_FEATURE_MEMBER_PORTAL`
- `BACKEND_INTERNAL_URL` (the backend's public URL, for the `/api/*` proxy rewrite; needed once the frontend is wired to the backend)
- `BACKEND_PROXY_SECRET` (same value as on the backend; server-side only, never `NEXT_PUBLIC_`)
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (for the sign-up and reset forms; same timing)

`NEXT_PUBLIC_FEATURE_MEMBER_PORTAL` is read at build time and baked into the output. Changing it in the dashboard has no effect until the frontend is rebuilt and redeployed.

### Build dependencies

`npm ci` skips `devDependencies` when `NODE_ENV=production` is set during the build. The backend keeps its build and migration tools (`tsup`, `drizzle-kit`) in `dependencies` so it works either way. The frontend's build needs its `devDependencies` (TypeScript, Tailwind). If a frontend build fails on a missing package, change its build command to `npm ci --include=dev && npm run build`.

## Working locally

```
cd frontend && npm ci && npm run dev
cd backend  && npm ci && npm run dev
```

Backend setup (Neon dev branch, migrations, seed) is in [backend/README.md](backend/README.md).
