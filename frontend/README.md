# frontend

The MSSN LAUTECH website and member portal, built with Next.js 16 (App Router). It holds no database credentials and no data logic. Accounts, sessions and the newsletter all go through the backend in `backend/`. This is Next 16, so read `AGENTS.md` before changing anything Next-specific. For example, `proxy.ts` is what older versions called middleware.

Setup, checks and deployment for the whole repo are in the [root README](../README.md).

## Routes

Public pages, in `app/(public)/`:

| Route | Page |
| --- | --- |
| `/` | Home |
| `/about` | About, including the committees |
| `/directorate`, `/directorate/[slug]` | Directorates and one page per directorate |
| `/events`, `/events/[slug]` | Events and weekly programmes, and one page per event |
| `/events/golden-ink`, `/events/golden-ink/verify` | The Golden Ink essay competition, its submission form (backend/docs/golden-ink-api.md) and its certificate check. Organisers export entries at `/portal/golden-ink` |
| `/executives` | The current executives |
| `/faq` | Questions and answers |
| `/press`, `/press/[slug]` | MSSN Press: the article list (filterable by category) and one page per article |
| `/rentals` | Items and spaces the society rents out |
| `/newsletter/confirmed` | Where the newsletter confirmation link lands |
| `/privacy`, `/terms` | Legal pages |

Sign-in pages, in `app/(auth)/`: `/login`, `/register`, `/forgot-password`, `/reset-password`.

Member portal, in `app/portal/`: `/portal`, `/portal/profile`, `/portal/dues`, `/portal/cbt`, `/portal/cbt/[testId]`, `/portal/gpa`, `/portal/hostel`, `/portal/tickets`, `/portal/tickets/[code]`.

The sign-in pages and the portal are behind the `memberPortal` flag (see [Feature flags](#feature-flags)).

## Where content is edited

The site's content is TypeScript data in `lib/content/`, one file per area. Edit the file and open a pull request. No database is involved.

| Content | File |
| --- | --- |
| Executives (and the session they serve) | `lib/content/executives.ts` |
| Events and weekly programmes | `lib/content/events.ts` |
| Countdowns in the bar above the site header | `lib/content/countdowns.ts` |
| Rentals: items, terms, contacts | `lib/content/rentals.ts` |
| Committees | `lib/content/committees.ts` |
| Directorates | `lib/content/directorates.ts` |
| About, home, FAQ, legal pages | `about.ts`, `home.ts`, `faq.ts`, `legal.ts` |
| Golden Ink | `lib/content/golden-ink.ts` |
| Academics and hostel lists (used by forms) | `academics.ts`, `hostels.ts` |
| Press articles | `content/press/<slug>.mdx` (see below) |

Files that start with a `SAMPLE` comment hold placeholder data for the exec team to confirm. In `rentals.ts`, a term whose body still starts with `PLACEHOLDER:` is hidden from the page. Images go under `public/` and are referenced by their path from there.

## MSSN Press

Each article is one file, `content/press/<slug>.mdx`. The file name is the URL slug. It exports a `metadata` object with `title`, `subtitle`, `category` (`campus`, `islamic` or `world`), `date` (`YYYY-MM-DD`) and `author`. It can also have an `image` (a local file under `public/`, with alt text) and an `originalUrl` (https, on the society's Substack). The type is `PostMeta` in `lib/content/press.ts`.

### The press content check

`npm run check:content` runs `scripts/check-press-content.mjs`. `npm run build` runs it before `next build`, so a failing post stops the build. It fails a post that has:

- a raw `<script>` or `<iframe>`;
- an inline event handler, such as `onclick`;
- a `javascript:` link;
- an image that isn't a local file under `public/`;
- a bad `originalUrl`.

The rules live in `lib/content/press-checks.mjs`. The article page uses the same `originalUrl` check, and `test/press-checks.test.mjs` tests the rules.

## How it talks to the backend

```text
browser ──/api/*──▶ frontend (proxy.ts) ──BACKEND_URL + X-Mssn-Proxy-Secret──▶ backend
server components ──GET /api/me (cookie forwarded)──────────────────────────▶ backend
```

- **The browser only talks to this site.** `proxy.ts` forwards every `/api/*` request to `BACKEND_URL`. On the way it:
  - replaces any client-sent `X-Mssn-Proxy-Secret` with ours;
  - cuts `X-Forwarded-For` down to the single real client address. That is the **last** entry, which Netlify appends. `x-real-ip`, `client-ip` and the entries to its left are client-controlled and are dropped. The same address reaches server code as `x-mssn-client-ip`, and a client-sent value of that header is always replaced. If no address can be derived outside development, the proxy fails closed (`503`). See `lib/backend-headers.ts`;
  - leaves `Cookie`, `Origin` and the body as they are.

  The backend's response, `Set-Cookie` included, comes back unchanged. The session cookie (`__Host-mssn_session`) is set by the backend, is `HttpOnly`, and is never read or stored by our code.
- **The proxy also runs on `/portal/*`, `/login` and `/register`.** Those pages' server code calls the backend, so they need the client address too. The proxy also passes the requested path on, so a signed-out visitor can be sent back to it after signing in. Server code on any other path gets no client address, and `lib/auth/session.ts` then refuses to call the backend.
- **Every call that changes something is made from the browser**: sign-up, sign-in, sign-out, password reset and change, and the newsletter. They use `fetch` to same-origin `/api/*` through `lib/api/client.ts`, so the backend sees the real `Origin` for its CSRF check. There are no server actions for these.
- **Server components that need the member** call `getCurrentMember()` or `requireMember()` in `lib/auth/session.ts`. That asks the backend's `GET /api/me` directly, forwarding only the session cookie and adding the secret. A 401 means "signed out", never an exception. Portal pages redirect signed-out visitors to `/login?next=<page>`; that decision is the backend's, not the browser's.
- **Turnstile** (`components/auth/turnstile.tsx`) loads Cloudflare's script with `next/script`. The token goes in the `X-Turnstile-Token` header for sign-up and password-reset requests, and in the `turnstileToken` body field for the newsletter.

Contracts: [backend/docs/auth-api.md](../backend/docs/auth-api.md), [backend/docs/newsletter-api.md](../backend/docs/newsletter-api.md).

## Environment

Names only. `.env.example` has a commented template; copy it to `.env.local`.

| Variable | Where it is used | Notes |
| --- | --- | --- |
| `BACKEND_URL` | server only (`proxy.ts`, `lib/auth/session.ts`) | The backend's base URL. Locally `http://localhost:10000`. |
| `BACKEND_PROXY_SECRET` | server only | Must equal the backend's `BACKEND_PROXY_SECRET`. Never prefix it with `NEXT_PUBLIC_`. In production builds the proxy refuses to forward without it (`503`). |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | browser | Public. Without it the forms say the security check isn't set up, and the newsletter strip shows "Coming soon". Cloudflare publishes always-pass test site keys for development. |
| `NEXT_PUBLIC_FEATURE_MEMBER_PORTAL` | build time | See [Feature flags](#feature-flags). |

`NEXT_PUBLIC_*` values are baked in at build time, so changing one needs a new build.

## Feature flags

Flags live in `lib/features.ts`. Each reads a `NEXT_PUBLIC_` variable. Set it to `true` or `false` to force it. Left unset, a flag is on under `next dev` and off in production builds.

There is one flag, `memberPortal` (`NEXT_PUBLIC_FEATURE_MEMBER_PORTAL`). While it is off:

- `/register` and everything under `/portal` return 404; organizer sign-in and password recovery remain available;
- the header's "Member portal" button says "Coming soon".

The private first-admin bootstrap at `/organizer/setup` is separate from this flag. It only opens when the backend has `INITIAL_ADMIN_SETUP_TOKEN` configured and no super admin exists. Remove that backend secret after creating and verifying the first administrator.

When enabling general member-portal registration, turn this flag on so `/register` and email links work. The isolated first-admin setup is separate. The newsletter isn't behind the flag and works as soon as the Turnstile site key is set.

The portal's dues, CBT, tickets, GPA and hostel pages still show sample data (`lib/portal/data.ts`, marked `TODO(backend)`). A banner says so. The backend routes for them exist; [backend/docs/portal-api.md](../backend/docs/portal-api.md#replacing-the-sample-data) maps each function to its route.

## Running it with the backend locally

1. **Backend** (see [backend/README.md](../backend/README.md)), on port 10000:
   - In `backend/.env.local` set `APP_URL=http://localhost:3000` and `TRUSTED_ORIGINS=http://localhost:3000`.
   - Use Cloudflare's always-pass Turnstile **test secret**.
   - Either leave `BACKEND_PROXY_SECRET` empty, or set a value of 32 or more characters.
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

`next dev` rewrites `AGENTS.md` when it starts. Don't commit that change by accident.

## Scripts

| Script | What it does |
| --- | --- |
| `dev` | gets the font (below), then `next dev` (with webpack) on port 3000 |
| `build` | gets the font, runs the press content check, then `next build` |
| `start` | serves the build |
| `lint` | ESLint |
| `typecheck` | `next typegen` (route types such as `PageProps`), then `tsc --noEmit`. Use this, not a bare `tsc`. |
| `test` | Vitest (the API client, error messages, the proxy's header handling, the session helper), then the press check tests on Node's test runner |
| `check:content` | the press content check on its own |
| `fonts` | gets the font on its own |

**The font.** Clash Display's licence ([app/fonts/ClashDisplay-LICENSE.txt](app/fonts/ClashDisplay-LICENSE.txt)) lets us use it on our site but not share the file, so it is not in git. `scripts/fetch-fonts.mjs` downloads the official copy from Fontshare into `app/fonts/` the first time (and does nothing once it is there), and stops if the file differs from the pinned SHA-256. Offline, download it from [fontshare.com](https://www.fontshare.com/fonts/clash-display) and put `ClashDisplay-Variable.woff2` in `app/fonts/` yourself.

## Deployment

The plan is Netlify, with deploys run from a GitHub Actions workflow. `netlify.toml` holds the build settings: `npm run build`, publish `.next`, and the Next.js runtime plugin. Neither the workflow nor the Netlify site exists yet. When they do:

- Set `BACKEND_URL` and `BACKEND_PROXY_SECRET` for production only. Without the secret, other builds' `/api` calls answer `503`, which keeps them off the production API.
- Set `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, with the production domain in the widget's allowed hostnames.
- Set `NEXT_PUBLIC_FEATURE_MEMBER_PORTAL` as wanted for launch.
- After the first deploy, run the forged `X-Forwarded-For` check in [backend/docs/production-checklist.md](../backend/docs/production-checklist.md#6-after-the-first-deploy).
