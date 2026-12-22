# Production checklist

Everything to do before the backend takes real traffic. The frontend runs on **Netlify**, deployed from GitHub Actions, and proxies `/api/*` to the backend on **Render**, which has a public URL. Work through the sections in order and tick them off.

- [Render environment](#1-render-environment)
- [Netlify environment](#2-netlify-environment)
- [The proxy secret](#3-the-proxy-secret)
- [Turnstile](#4-turnstile)
- [Database roles](#5-database-roles)
- [Client IP and `TRUST_PROXY`](#client-ip-and-trust_proxy)
- [After the first deploy](#6-after-the-first-deploy)
- [Brevo sending limits](#7-brevo-sending-limits)
- [The first super admin](#8-the-first-super-admin)
- [Paystack](#9-paystack)

## 1. Render environment

Names only. Values go in the Render dashboard, never in the repo. Boot validates all of them and names the variable (never the value) if one is wrong.

- [ ] `NODE_ENV` = `production`
- [ ] `NODE_VERSION` = `22`
- [ ] `DATABASE_URL`: pooled Neon URL as `mssn_app` ([db-roles.md](db-roles.md), step 6)
- [ ] `DATABASE_URL_UNPOOLED`: direct Neon URL as `mssn_migrator`
- [ ] `BACKEND_PROXY_SECRET` (section 3)
- [ ] `TRUST_PROXY` (see [Client IP](#client-ip-and-trust_proxy))
- [ ] `BETTER_AUTH_SECRET`, `AUDIT_HMAC_SECRET`: random, 32+ characters, different from each other and from `BACKEND_PROXY_SECRET`
- [ ] `APP_URL`: the site's https origin
- [ ] `TRUSTED_ORIGINS`: the site's https origin(s), including `APP_URL`
- [ ] `CORS_ALLOWED_ORIGINS`: leave **empty**. Browsers never call Render directly, and could not anyway: they do not have the proxy secret.
- [ ] `TURNSTILE_SECRET_KEY` (section 4)
- [ ] `BREVO_API_KEY`, `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME`, optionally `MAIL_REPLY_TO_ADDRESS`
- [ ] `BREVO_LIST_ID`, `BREVO_DOI_TEMPLATE_ID`, `NEWSLETTER_CONFIRM_REDIRECT_URL`
- [ ] `PAYSTACK_SECRET_KEY` (section 9). Optional: leave it unset to launch without online payment
- [ ] `LOG_LEVEL` = `info` (optional; `info` is the default)
- [ ] `COOKIE_SECRET`: not needed yet (no signed cookies)
- [ ] Not set: `ALLOW_SEED` (the seed refuses to run in production anyway)
- [ ] Service settings as in the root [README.md](../../README.md#deployment): root `backend`, pre-deploy `npm run db:migrate`, health check `/health`

## 2. Netlify environment

The frontend deploys to Netlify from [`.github/workflows/netlify-deploy.yml`](../../.github/workflows/netlify-deploy.yml) with the Netlify CLI, not through Netlify's Git integration (that needs a paid plan for private organisation repositories). The build settings are in `frontend/netlify.toml`. The site's base directory is `frontend`.

- The workflow runs on pushes to `main` that touch `frontend/`, and by hand ("Run workflow") for a redeploy. Pull requests get no deploy previews.
- Lint, typecheck, tests and the press content check run first; if one fails, nothing is deployed.
- `netlify deploy --prod --context production` builds in GitHub Actions with the site's **production-context** variables, read from Netlify, and publishes. Without `--context production` the CLI would use the `dev` context.
- After the deploy, a smoke test fails the run if the home page doesn't answer 200 or if the newsletter form is disabled (the sign that `NEXT_PUBLIC_TURNSTILE_SITE_KEY` was missing at build time).

Variables:

- [ ] `BACKEND_URL`: the backend's **public** Render URL (`https://<service>.onrender.com`). Production context only.
- [ ] `BACKEND_PROXY_SECRET`: the same value as on Render. Server-side only: no `NEXT_PUBLIC_` prefix. Production context only, not Deploy Previews or branch deploys, so those builds cannot call the production API (their `/api` calls answer `503`).
- [ ] `NEXT_PUBLIC_TURNSTILE_SITE_KEY`: the real site key (it is public by design)
- [ ] `NEXT_PUBLIC_FEATURE_MEMBER_PORTAL` as wanted for launch
- [ ] No `BREVO_*` variables on Netlify (the frontend doesn't use Brevo)
- [ ] Mark `BACKEND_PROXY_SECRET` as **Contains secret values** in Netlify, with the Functions scope. A CLI build then only sees a masked value, which is fine: the frontend reads it at runtime on Netlify, not at build time
- [ ] Leave `NEXT_PUBLIC_TURNSTILE_SITE_KEY` **unmarked** (not secret), with the Builds scope. It is read at build time, and a CLI build only gets secret values masked
- [ ] GitHub holds only `NETLIFY_AUTH_TOKEN` and `NETLIFY_SITE_ID`, as repository secrets. `BACKEND_PROXY_SECRET` is never put in GitHub
- **Client IP.** `proxy.ts` takes the visitor's address from the **last** `X-Forwarded-For` entry, the one Netlify appends. It never uses `x-real-ip` or `client-ip`, which arrive exactly as the client sent them. If no address can be derived, the proxy fails closed (`503`). Details are in [Client IP and `TRUST_PROXY`](#client-ip-and-trust_proxy).
- [ ] After any hosting or DNS change, rerun the forged-header test in [section 6](#6-after-the-first-deploy).

## 3. The proxy secret

The backend refuses every request except `/health` unless `X-Mssn-Proxy-Secret` matches `BACKEND_PROXY_SECRET`. The comparison runs in constant time, and the refusal is a plain `403 forbidden` that does not say why. Only after that check does it believe `X-Forwarded-For`. Boot fails in production without the secret.

- [ ] Generate it once: `openssl rand -base64 32` (32 random bytes). Paste it straight into Render and Netlify; do not put it in a file, a chat or a ticket.
- [ ] Set it **identically** on Render (`BACKEND_PROXY_SECRET`) and on Netlify (`BACKEND_PROXY_SECRET`).
- [ ] **Rotating** means changing both. The backend accepts one value at a time, so between the two changes every `/api` request fails with 403. Do it at a quiet hour:
  1. generate a new value;
  2. set it on Render and on Netlify;
  3. redeploy both, Render first. On Netlify, run the Netlify Deploy workflow by hand (Netlify only picks up the new value on a new deploy);
  4. check that sign-in works. The gap lasts about as long as the Netlify deploy.
- [ ] Rotate it if it may have leaked (for example someone left the team who had dashboard access), and after anyone has pasted it somewhere they should not have.

## 4. Turnstile

- [ ] `TURNSTILE_SECRET_KEY` on Render is the real secret from the Cloudflare dashboard (Turnstile → your widget → Settings), and `NEXT_PUBLIC_TURNSTILE_SITE_KEY` on Netlify is the matching site key.
- [ ] The widget's allowed hostnames include the production domain.
- Boot refuses Cloudflare's published test secrets (`1x…AA`, `2x…AA`, `3x…AA`) in production, so a forgotten test key fails the deploy instead of letting every bot through.

## 5. Database roles

- [ ] Follow the runbook in [db-roles.md](db-roles.md): dev branch first, then production. `db-roles-verify.sql` shows `ok = true` on every row.
- [ ] Connection strings use `sslmode=verify-full`.
- [ ] `npm run db:migrate` succeeds as `mssn_migrator` (it is Render's pre-deploy command, so a successful deploy proves it).

## Client IP and `TRUST_PROXY`

Rate limits, the audit log's IP hash and Turnstile's `remoteip` all use `request.clientIp`. On a request that carried the proxy secret, that is the `X-Forwarded-For` entry `TRUST_PROXY` points at. On anything else it is the TCP peer, but anything else has already been refused.

**How the count works.** Express-style "trust the nearest N hops": Fastify lists the addresses from nearest to furthest, `[TCP peer, last X-Forwarded-For entry, ..., first entry]`, and takes position `N` (counting the peer as 0). If `N` is past the end, it takes the first (leftmost) entry.

**The chain**, and what each hop does to `X-Forwarded-For`:

1. **Browser → Netlify.** Measured on a Netlify preview with forged headers:
   - `x-real-ip` and `client-ip` reach the frontend **exactly as the client sent them**, so they are never trusted.
   - `x-nf-client-connection-ip` is absent in `proxy.ts`, and in route handlers it is a Netlify internal hop, so it isn't used.
   - In `proxy.ts`, `X-Forwarded-For` is `<whatever the client sent>, <real client address>`: Netlify **appends the real address as the last entry**, and everything to its left is client-controlled.
   - Further in (route handlers, server components) Netlify appends more internal hops, so counting from the right isn't stable there.
2. **In `proxy.ts`.** It takes the last entry, checks it is a well-formed IPv4 or IPv6 address, and:
   - passes it to server code as `x-mssn-client-ip`, deleting any client-sent value first;
   - sends the backend `X-Forwarded-For` with exactly that one address, dropping the client's `X-Forwarded-For`, `x-real-ip`, `client-ip` and `Forwarded`.

   **If the address can't be derived, it fails closed**: `/api/*` answers `503` and server components don't call the backend. From here on, the header has nothing the client wrote. The logic is in `frontend/lib/backend-headers.ts`, with tests.
3. **Netlify → Render.** Netlify's servers call the public Render URL. Render's edge sees a Netlify address as its client and appends it.
4. **Inside Render.** Render forwards through its own proxies to our process. Render does not document how many. Community reports (not Render documentation) put a directly-called Express app at **3**, meaning the caller sits at position 3.

So when Render's caller is Netlify, Netlify sits at position 3 and the real client one further out:

```text
positions:  0            1 … 2                 3                 4
            Render peer  Render's own hops     Netlify address   client (set by proxy.ts)
```

**Start with `TRUST_PROXY=4`.** Reasoning: 3 for Render (community figure), plus 1 for Netlify. It is a starting value, not a known one: the Render figure is unconfirmed, and Netlify may add an entry of its own on the outgoing call. The check below settles it.

**If the domain is ever put behind Cloudflare's proxy** (orange cloud), the last `X-Forwarded-For` entry `proxy.ts` sees becomes Cloudflare's address instead of the visitor's. Revisit the logic in `frontend/lib/backend-headers.ts` before turning that on, or every visitor ends up sharing a Cloudflare address.

Which way a wrong value fails, given that `proxy.ts` sends exactly one address:

- **Too low** (e.g. 3): the backend sees a Netlify address. Every visitor then shares one rate-limit bucket and is locked out together.
- **Too high**: Fastify runs off the end of the list and takes the leftmost entry, which is the address `proxy.ts` set, so it still works. Prefer the exact value anyway. If `proxy.ts` ever stopped overwriting the header, a too-high count would hand the choice of address to the visitor.
- Without the secret, no value of `TRUST_PROXY` matters: the request is refused.

### On the site's own server (DigitalOcean)

The site is moving to one server, a DigitalOcean droplet, that runs both halves ([deploy/server/README.md](../../deploy/server/README.md)). The chain there is shorter and fully under our control:

1. **Browser → Caddy.** Caddy sets `X-Forwarded-For` to exactly the TCP peer (`header_up X-Forwarded-For {remote_host}` in `deploy/server/Caddyfile.base`), so nothing the visitor sent in that header survives.
2. **Caddy → Next.js** (standalone server on `127.0.0.1:3000`). Next adds no entry when the header is already present. Checked against a standalone build of this app: a request carrying `X-Forwarded-For: 203.0.113.9` reached the backend with exactly `203.0.113.9`, and `6.6.6.6, 203.0.113.10` with exactly `203.0.113.10`. `proxy.ts` takes the last (only) entry as before.
3. **Next.js → backend** on `127.0.0.1:10000`. The TCP peer is `127.0.0.1`, and the entry next to it is the address `proxy.ts` sent:

```text
positions:  0                    1
            127.0.0.1 (Next.js)  client (set by proxy.ts)
```

So `TRUST_PROXY=1`, exact. It is fixed in `deploy/server/mssn-backend.service`, where `backend.env` can't override it. The backend listens on `127.0.0.1` only. The one public path to it is Paystack's webhook, which Caddy sends straight to the backend and which is believed only for its signature. Still run the forged-header test in section 6 once after the switch-over, with the logs read through `journalctl -u mssn-backend` instead of Render's.

## 6. After the first deploy

Run these against production (or a staging pair of Render and Netlify sites set up the same way).

- [ ] **After any hosting or DNS change** (a new host, a new domain, a CDN or Cloudflare proxy in front), rerun the forged-header test below. Which `X-Forwarded-For` entry is the real visitor depends on exactly what sits in front of the site.

- [ ] **Direct calls are refused.** From your machine:

  ```sh
  curl -i -H 'X-Forwarded-For: 6.6.6.6' https://<service>.onrender.com/api/me      # 403, {"error":{"code":"forbidden",...}}
  curl -i https://<service>.onrender.com/health                                  # 200
  ```

  Render's log shows `request without a valid proxy secret refused` with the path and request id, and nothing else about the request.

- [ ] **The proxy is accepted, and the client IP is right.**
  1. Set `LOG_LEVEL=debug` on the Render service (it restarts).
  2. Note your public IP: `curl -s https://ifconfig.me`.
  3. Through the site, with a forged header:

     ```sh
     curl -i -H 'X-Forwarded-For: 6.6.6.6' -H 'X-Real-IP: 6.6.6.6' -H 'Client-IP: 6.6.6.6' -H 'X-Mssn-Client-Ip: 6.6.6.6' https://<site>/api/me
     # 401: through the proxy, not signed in
     ```

  4. In Render's logs, find the `proxy secret accepted` line for that request. `clientIp` must be **your IP**.
     - `6.6.6.6`: a forged value got through. The host is not appending the real address last, or something in front changed; fix the frontend before launch.
     - A Netlify, AWS or Cloudflare address: either `TRUST_PROXY` is too low (add 1, redeploy, repeat), or something in front of the site is now the last `X-Forwarded-For` entry (see the Cloudflare note above).
     - Your IP: done. If you want the exact value rather than one that runs off the end, lower `TRUST_PROXY` by 1 and repeat. The lowest value that still shows your IP is the exact one.
  5. Repeat once from a phone on mobile data. It should show the phone's address, not yours.
  6. Set `LOG_LEVEL` back to `info`.
- [ ] Sign up, confirm, sign in and sign out once through the real site.
- [ ] Submit the newsletter form with your own address and confirm the double opt-in email arrives.

## 7. Brevo sending limits

- [ ] In Brevo (Plan / Usage), check the account's **daily sending limit**. The free plan's daily cap has been 300 emails a day; confirm the current figure for your plan.
- [ ] Compare it with launch traffic. Each sign-up sends a verification email (more if they ask for a resend), each password reset sends one, each newsletter signup sends one double opt-in email, and a refused registration sends one notice.
- [ ] If launch day could get near the cap, upgrade the plan for the launch period. Past the cap, verification and reset emails fail: the user sees success but nothing arrives, and the backend logs the provider error. Newsletter signups may answer `503`.
- [ ] `npm run mail:test -- <your address> --confirm` from a machine with the production Brevo key checks inbox placement. It sends one real email.

## 8. The first super admin

The general member portal can stay off. Use the isolated first-admin setup instead:

- [ ] In the Render backend environment, set `INITIAL_ADMIN_SETUP_TOKEN` to a private random value of at least 32 characters. Keep it out of GitHub and Netlify.
- [ ] Open `https://mssnlautech.org/organizer/setup`, enter the setup code and create the administrator's account.
- [ ] The person confirms the email. Sign-in remains blocked until confirmation.
- [ ] Remove `INITIAL_ADMIN_SETUP_TOKEN` from Render after setup; the endpoint also closes automatically as soon as the first super-admin role is created.

- [ ] Check that the signed-in account has the `super_admin` role. Further roles can be granted through the Dawrah access page or admin API.

## 9. Paystack

Online dues and Sadaqah go through Paystack. Without `PAYSTACK_SECRET_KEY` the portal still shows dues and history, and checkout answers `503`. The API contract is in [portal-api.md](portal-api.md#dues-and-payments).

- [ ] The Paystack business is verified (live keys need it), with payouts going to the society's account.
- [ ] Set `PAYSTACK_SECRET_KEY` on Render: `sk_test_...` while testing, `sk_live_...` for launch. It is the only Paystack value the backend needs; it also verifies webhook signatures. Never put it on Netlify or in GitHub.
- [ ] In Paystack (Settings → API Keys & Webhooks), set the **webhook URL** to the Render service directly: `https://<service>.onrender.com/api/payments/paystack/webhook`. That path is the one exception to the proxy secret: Paystack can't send it, so the HMAC signature is checked instead. Test and live mode each have their own webhook URL and keys.
- [ ] Leave the **callback URL** in the dashboard empty. Each checkout sets it to `<APP_URL>/portal/dues`.
- [ ] Before launch, set the session's dues as a super admin: `POST /api/admin/dues/sessions` with `{ "session": "2026/2027", "amountNaira": 2000 }`.
- [ ] Test-mode run-through: pay dues with a Paystack test card, check that the portal shows it paid, the receipt email arrives, and Render's log has no `request rejected` for the webhook. Then switch to the live key and webhook URL.
