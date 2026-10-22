# frontend

The MSSN LAUTECH website and member portal: Next.js 16 (App Router), deployed on **Vercel**. It holds no database credentials and no data logic. Everything about accounts, sessions and the newsletter goes through the backend (`backend/`, a separate Render service). This is Next 16: read `AGENTS.md` before changing anything Next-specific (for example, `proxy.ts` is what older versions called middleware).

## How it talks to the backend

```text
browser ──/api/*──▶ frontend (proxy.ts) ──BACKEND_URL + X-Mssn-Proxy-Secret──▶ backend
server components ──GET /api/me (cookie forwarded)──────────────────────────▶ backend
```

- **The browser only talks to this site.** `proxy.ts` forwards every `/api/*` request to `BACKEND_URL`. On the way it:
  - replaces any client-sent `X-Mssn-Proxy-Secret` with ours;
  - cuts `X-Forwarded-For` down to the single real client address. That is the **last** entry, which Netlify appends; `x-real-ip`, `client-ip` and the entries to its left are client-controlled and are dropped. The same address reaches server code as `x-mssn-client-ip`, and a client-sent value of that header is always replaced. If no address can be derived, the proxy fails closed (`503`). See `lib/backend-headers.ts`;
  - leaves `Cookie`, `Origin` and the body as they are.

  The backend's response, `Set-Cookie` included, comes back unchanged. The session cookie (`__Host-mssn_session`) is set by the backend, is `HttpOnly`, and is never read or stored by our code.
- **Every call that changes something is made from the browser**: sign-up, sign-in, sign-out, password reset and change, newsletter. They use `fetch` to same-origin `/api/*` through `lib/api/client.ts`, so the backend sees the real `Origin` (its CSRF check). There are no server actions for these.
- **Server components that need the member** call `getCurrentMember()` / `requireMember()` in `lib/auth/session.ts`. This asks the backend's `GET /api/me` directly, forwarding only the session cookie and adding the secret. A 401 means "signed out", never an exception. Portal pages redirect signed-out visitors to `/login?next=<page>`; that decision is the backend's, not the browser's.
- **Turnstile** (`components/auth/turnstile.tsx`) loads Cloudflare's script with `next/script`. The token goes in the `X-Turnstile-Token` header for sign-up and password-reset requests, and in the `turnstileToken` body field for the newsletter.

Contracts: [backend/docs/auth-api.md](../backend/docs/auth-api.md), [backend/docs/newsletter-api.md](../backend/docs/newsletter-api.md).

## Environment

Names only; `.env.example` has a commented template. Copy it to `.env.local`.

| Variable | Where it is used | Notes |
| --- | --- | --- |
| `BACKEND_URL` | server only (`proxy.ts`, `lib/auth/session.ts`) | The backend's base URL. Vercel: its public Render URL. Locally: `http://localhost:10000`. |
| `BACKEND_PROXY_SECRET` | server only | Must equal the backend's `BACKEND_PROXY_SECRET`. Never prefix with `NEXT_PUBLIC_`. In production builds the proxy refuses to forward without it (503). |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | browser | Public. Without it the forms say the security check isn't set up, and the newsletter strip shows "Coming soon". Cloudflare publishes always-pass test site keys for development. |
| `NEXT_PUBLIC_FEATURE_MEMBER_PORTAL` | build time | `true` opens sign-in, sign-up and `/portal`. Unset: on in `next dev`, off in production builds. |
| `NEXT_PUBLIC_COMING_SOON` | build time | `false` shows the real home page at `/`; anything else shows the coming-soon page. |

`NEXT_PUBLIC_*` values are baked in at build time: changing one on Vercel needs a redeploy.

## Running it with the backend locally

1. **Backend** (see [backend/README.md](../backend/README.md)), on port 10000:
   - In `backend/.env.local` set `APP_URL=http://localhost:3000` and `TRUSTED_ORIGINS=http://localhost:3000`.
   - Use Cloudflare's always-pass Turnstile **test secret**.
   - Either leave `BACKEND_PROXY_SECRET` empty, or set a 32+ character value.
   - Run `npm run dev`.
2. **Frontend**, on port 3000. In `frontend/.env.local` set:

   ```text
   BACKEND_URL=http://localhost:10000
   BACKEND_PROXY_SECRET=          # exactly the backend's value, or empty if the backend's is empty
   NEXT_PUBLIC_TURNSTILE_SITE_KEY= # Cloudflare's always-pass test site key
   ```

   Then `npm ci && npm run dev` and open <http://localhost:3000>. The portal flag is on by default under `next dev`.
3. If every `/api` call answers `403 forbidden`, the two `BACKEND_PROXY_SECRET` values differ. A `503 backend_unavailable` means `BACKEND_URL` is missing, or this is a production build without the secret.

Confirmation and reset emails link to `APP_URL`, so with the settings above they open your local site.

## Scripts

`dev`, `build`, `start`, `lint`, `typecheck` (generates route types, then `tsc`), `test` (Vitest: the API client, error messages, the proxy's header handling and the `?next=` check).

## Feature flags and launch

`lib/features.ts`. While `memberPortal` is off (production builds unless `NEXT_PUBLIC_FEATURE_MEMBER_PORTAL=true`):

- `/login`, `/register`, `/forgot-password`, `/reset-password` and everything under `/portal` return 404;
- the header's "Member portal" button says "Coming soon".

The code behind them is complete, and the backend's emails link to `/login` and `/reset-password`, so **turn the flag on before anyone can sign up**. Otherwise confirmation links land on a 404. The newsletter is not gated: it works as soon as the Turnstile site key is set.

The portal's dues, CBT, tickets, GPA and hostel pages still show sample data (`lib/portal/data.ts`, marked `TODO(backend)`), because the backend has no routes for them yet. A banner says so.

## Deploying on Vercel

- [ ] Project **Root Directory** is `frontend`.
- [ ] `BACKEND_URL` and `BACKEND_PROXY_SECRET` set for the **Production** environment **only**. Leave `BACKEND_PROXY_SECRET` unset for Preview, so preview deployments cannot call the production API (their `/api` calls answer 503).
- [ ] `NEXT_PUBLIC_TURNSTILE_SITE_KEY` set (Production, and Preview if previews should show the widget), with the production domain in the widget's allowed hostnames.
- [ ] `NEXT_PUBLIC_FEATURE_MEMBER_PORTAL` / `NEXT_PUBLIC_COMING_SOON` as wanted for launch.
- [ ] No `BREVO_*` variables: the frontend no longer uses Brevo. Delete any left over.
- [ ] After the first deploy, run the forged `X-Forwarded-For` check through the proxy, as described in [backend/docs/production-checklist.md](../backend/docs/production-checklist.md#6-after-the-first-deploy). The backend's `proxy secret accepted` log line must show your real IP, not `6.6.6.6`.
