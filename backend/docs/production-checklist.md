# Production checklist

Everything to do before the backend takes real traffic. The frontend runs on **Vercel** and proxies `/api/*` to the backend on **Render**, which has a public URL. Work through the sections in order and tick them off.

- [Render environment](#1-render-environment)
- [Vercel environment](#2-vercel-environment)
- [The proxy secret](#3-the-proxy-secret)
- [Turnstile](#4-turnstile)
- [Database roles](#5-database-roles)
- [Client IP and `TRUST_PROXY`](#client-ip-and-trust_proxy)
- [After the first deploy](#6-after-the-first-deploy)
- [Brevo sending limits](#7-brevo-sending-limits)
- [The first super admin](#8-the-first-super-admin)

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
- [ ] `LOG_LEVEL` = `info` (optional; `info` is the default)
- [ ] `COOKIE_SECRET`: not needed yet (no signed cookies)
- [ ] Not set: `ALLOW_SEED` (the seed refuses to run in production anyway)
- [ ] Service settings as in the root [README.md](../../README.md#render-settings): root `backend`, pre-deploy `npm run db:migrate`, health check `/health`

## 2. Vercel environment

- [ ] `BACKEND_INTERNAL_URL`: the backend's **public** Render URL (`https://<service>.onrender.com`)
- [ ] `BACKEND_PROXY_SECRET`: the same value as on Render. Server-side only: no `NEXT_PUBLIC_` prefix.
- [ ] `NEXT_PUBLIC_TURNSTILE_SITE_KEY`: the real site key (it is public by design)
- [ ] `frontend/proxy.ts` exists as shown in [auth-api.md](auth-api.md#1-same-origin-access-through-a-next-rewrite) and sets `x-mssn-proxy-secret` and a single-entry `x-forwarded-for` on every `/api/*` request
- [ ] The Vercel project's Root Directory is `frontend`

## 3. The proxy secret

The backend refuses every request except `/health` unless `X-Mssn-Proxy-Secret` matches `BACKEND_PROXY_SECRET`. The comparison runs in constant time, and the refusal is a plain `403 forbidden` that does not say why. Only after that check does it believe `X-Forwarded-For`. Boot fails in production without the secret.

- [ ] Generate it once: `openssl rand -base64 32` (32 random bytes). Paste it straight into Render and Vercel; do not put it in a file, a chat or a ticket.
- [ ] Set it **identically** on Render (`BACKEND_PROXY_SECRET`) and on Vercel (`BACKEND_PROXY_SECRET`).
- [ ] **Rotating** means changing both. The backend accepts one value at a time, so between the two changes every `/api` request fails with 403. Do it at a quiet hour:
  1. generate a new value;
  2. set it on Render and on Vercel;
  3. redeploy both, Render first (Vercel only picks up the new value on a new deployment);
  4. check that sign-in works. The gap lasts about as long as the Vercel deployment.
- [ ] Rotate it if it may have leaked (for example someone left the team who had dashboard access), and after anyone has pasted it somewhere they should not have.

## 4. Turnstile

- [ ] `TURNSTILE_SECRET_KEY` on Render is the real secret from the Cloudflare dashboard (Turnstile → your widget → Settings), and `NEXT_PUBLIC_TURNSTILE_SITE_KEY` on Vercel is the matching site key.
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

1. **Browser → Vercel.** Vercel's documentation says its edge overwrites any `X-Forwarded-For` a client sends, and gives the client address in `x-real-ip`. Then `proxy.ts` replaces the header with exactly that one address. From here on, the header starts with the real client and has nothing the client wrote.
2. **Vercel → Render.** Vercel's servers call the public Render URL. Render's edge sees a Vercel address as its client and appends it.
3. **Inside Render.** Render forwards through its own proxies to our process. Render does not document how many. Community reports (not Render documentation) put a directly-called Express app at **3**, meaning the caller sits at position 3.

So when Render's caller is Vercel, Vercel sits at position 3 and the real client one further out:

```text
positions:  0            1 … 2                 3                4
            Render peer  Render's own hops     Vercel address   client (set by proxy.ts)
```

**Start with `TRUST_PROXY=4`.** Reasoning: 3 for Render (community figure), plus 1 for Vercel. It is a starting value, not a known one: the Render figure is unconfirmed, and Vercel may add an entry of its own on the outgoing call. The check below settles it.

Which way a wrong value fails, given that `proxy.ts` sends exactly one address:

- **Too low** (e.g. 3): the backend sees a Vercel address. Every visitor then shares one rate-limit bucket and is locked out together.
- **Too high**: Fastify runs off the end of the list and takes the leftmost entry, which is the address `proxy.ts` set, so it still works. Prefer the exact value anyway. If `proxy.ts` ever stopped overwriting the header, a too-high count would hand the choice of address to the visitor.
- Without the secret, no value of `TRUST_PROXY` matters: the request is refused.

## 6. After the first deploy

Run these against production (or a staging pair of Render and Vercel services set up the same way).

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
     curl -i -H 'X-Forwarded-For: 6.6.6.6' https://<site>/api/me     # 401: through the proxy, not signed in
     ```

  4. In Render's logs, find the `proxy secret accepted` line for that request. `clientIp` must be **your IP**.
     - `6.6.6.6`: the forged value got through. `proxy.ts` is not overwriting `x-forwarded-for`; fix the frontend before launch.
     - A Vercel, AWS or Cloudflare address: `TRUST_PROXY` is too low. Add 1, redeploy, repeat.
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

There is no HTTP route for this, on purpose.

- [ ] The person registers on the live site and clicks the confirmation link.
- [ ] Then, with the production environment, run once:

  ```sh
  npm run admin:create -- --email <their address> --confirm-production
  ```

  Run it in the Render service's Shell (it has the environment already), or locally with `DATABASE_URL` pointing at production as `mssn_app`. The command refuses to run with `NODE_ENV=production` unless `--confirm-production` is passed. It writes an audit row.
- [ ] Check: that person's `GET /api/me` lists `super_admin`. Further roles are granted through the admin API, by a super admin.
