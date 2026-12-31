# Auth API contract

Everything the frontend needs to sign people up, sign them in and call protected routes. It is written so the frontend work can be done from this page alone. The backend validates everything again; the frontend's zod schemas are for form feedback only.

- [Setup the frontend needs](#setup-the-frontend-needs): rewrite, Turnstile, pages
- [Conventions](#conventions): format, errors, cookies, CSRF, rate limits
- [Endpoints](#endpoints)
- [Flows](#flows): sign-up, sign-in, reset, what to show when
- [Roles and verification](#roles-and-verification)

## Setup the frontend needs

### 1. Same-origin access through a Next rewrite

The browser must only ever talk to the site's own origin, and every request the site forwards must carry the shared proxy secret. The backend has a public Render URL, so without the secret anyone could call it directly with a made-up `X-Forwarded-For` and dodge the per-IP limits; the backend answers such requests `403 forbidden` on every path except `/health`.

A plain `rewrites()` entry in `next.config.ts` cannot add a request header, so the rewrite lives in [`frontend/proxy.ts`](../../frontend/proxy.ts) (Next 16's name for middleware). For every `/api/*` request it:

- replaces any client-sent `x-mssn-proxy-secret` with the real one;
- sets `x-forwarded-for` to exactly one address: the **last** `X-Forwarded-For` entry, which Netlify appends (`x-real-ip`, `client-ip` and the entries to its left are client-controlled and are dropped). The same address reaches server code as `x-mssn-client-ip`. If it can't be derived, the proxy answers `503` instead of forwarding. See [production-checklist.md](production-checklist.md#client-ip-and-trust_proxy);
- leaves `Cookie`, `Origin` and the body untouched;
- passes the backend's response, `Set-Cookie` included, back as it is.

The header logic is in `frontend/lib/backend-headers.ts`, with tests.

- `BACKEND_URL` is the backend's **public** Render URL (`https://<service>.onrender.com`). The frontend's host is outside Render's private network, so the internal address does not work from there. Locally: `http://localhost:10000`.
- `BACKEND_PROXY_SECRET` is the same value as on the backend service. Server-side only: never prefix it with `NEXT_PUBLIC_`, never log it, never send it to the browser. Locally it can be left unset on both sides (the backend then skips the check). In a production build the proxy answers `503 backend_unavailable` instead of forwarding without it, which is how preview deployments are kept off the production API.
- Cookies are then host-only on the site's own domain (no `Domain` attribute), which is what the backend sets them for, and no CORS is involved.
- The backend only accepts state-changing requests whose `Origin` is in its `TRUSTED_ORIGINS`. Browsers send the right `Origin` automatically on same-origin `fetch`. Set `TRUSTED_ORIGINS` to the site origin (and `http://localhost:3000` in development only).
- Behind the proxy the backend sees the frontend's host (Netlify) as the caller. It believes `X-Forwarded-For` only on requests that carried the secret, and `TRUST_PROXY` must count that hop too. The reasoning, the starting value and the check to run after the first deploy are in [production-checklist.md](production-checklist.md#client-ip-and-trust_proxy).
- Server components and server actions must not call the API for the user. Calls that need the user's session are made from the browser so the cookie travels. If a server component must read the session, forward the incoming `cookie` header to the backend yourself (the frontend's `lib/auth/session.ts` does this for `GET /api/me`, with the proxy secret and the client address). A refreshed session cookie in that response cannot be passed on from a server component, so the portal also makes one browser call to `/api/me` per visit.

### 2. Cloudflare Turnstile widget

Sign-up and "forgot password" need a Turnstile token, or the backend refuses them.

- Render the widget (managed mode) on the register form and the forgot-password form, using the **site key** (public, e.g. `NEXT_PUBLIC_TURNSTILE_SITE_KEY`). The secret key lives only on the backend (`TURNSTILE_SECRET_KEY`).
- When the user submits, send the widget's token in the request header **`X-Turnstile-Token`**. (Not in the body.)
- A token works **once** and expires after about 5 minutes. After every submit, success or failure, reset the widget (`turnstile.reset()`) so the next attempt gets a fresh token.
- Handle two errors: `captcha_failed` (400, token missing/rejected/used: reset the widget and ask them to try again) and `captcha_unavailable` (503, Cloudflare could not be reached: the backend fails closed, so ask them to try again shortly).
- Development: Cloudflare publishes test keys that always pass (a test site key for the widget and a matching test secret key for the backend). Look them up in Cloudflare's Turnstile docs under "testing"; do not use real keys in `.env.local` on shared machines.
- Sign-in, resend-verification and reset-password-with-token do not need a token.

### 3. Pages the backend links to

The emails contain links into the site, so these routes must exist:

| Route | Used for |
| --- | --- |
| `/login` | After verifying an email the browser lands on `/login?verified=1`. On failure it lands on `/login?error=<CODE>` (`INVALID_TOKEN`, `TOKEN_EXPIRED`, `USER_NOT_FOUND`). Show a message for each. |
| `/reset-password?token=<token>` | Password reset form. Read `token` from the query and POST it with the new password to `/api/auth/reset-password`. |

### 4. Request basics

- Send `Content-Type: application/json` and a JSON body on every POST/PUT/PATCH, **including an empty `{}`** for calls that take no input (sign-out, sign-out-all, PUT with no body). An empty body with the JSON content type is rejected with 400.
- Use `fetch("/api/...", { method, headers: {"content-type": "application/json"}, body: JSON.stringify(...) })`. Same-origin cookies are included by default.
- Only the paths listed below exist. Anything else under `/api/auth/*` is 404 on purpose.

## Conventions

### Success

JSON. Most state-changing calls answer `{ "status": "ok" }`, sometimes with a `message` or extra fields (listed per endpoint).

### Errors

Every error has this shape, with a stable `code` to branch on and a `message` safe to show:

```json
{
  "error": {
    "code": "validation_error",
    "message": "Some fields are invalid.",
    "issues": [{ "path": "email", "message": "Use a permanent email address, not a temporary one." }]
  },
  "requestId": "6b0f6c9e-...-..."
}
```

`issues` appears only for `validation_error`; `path` is the field name (`password`, `matricNumber`, ...). A few errors also carry `details`, flat facts to show beside the code (each one is listed with its endpoint). `requestId` is also returned as the `x-request-id` header: quote it when reporting a problem.

| HTTP | `code` | Meaning |
| --- | --- | --- |
| 400 | `validation_error` | Fields invalid. Use `issues` to mark fields. |
| 400 | `bad_request` | Body not understood (malformed JSON, missing content type). |
| 400 | `captcha_failed` | Turnstile token missing, rejected or already used. |
| 400 | `invalid_token` | Reset or verification link invalid, expired or already used. |
| 400 | `invalid_password` | Current password wrong (change-password). |
| 401 | `unauthorized` | Not signed in, or the session ended. Send them to `/login`. |
| 401 | `invalid_credentials` | Wrong email or password (the same answer for an unknown email). |
| 403 | `email_not_verified` | Correct password but the email is not confirmed yet. Offer "resend link". |
| 403 | `invalid_origin` | Request did not come from the site (CSRF check). Should not happen in normal use. |
| 403 | `forbidden` | Signed in but lacks the role. Also every response to a request that did not come through the site's `/api` proxy (missing or wrong proxy secret); should not happen in normal use. |
| 403 | `member_not_verified` | The route needs a verified member (see [verification](#roles-and-verification)). |
| 404 | `not_found` | |
| 409 | `last_super_admin` | Admin endpoint refused to remove the last super admin. |
| 413 | `payload_too_large` | Body over 100 KB. |
| 429 | `rate_limited` | Too many attempts. Wait the number of seconds in the `Retry-After` header. |
| 503 | `captcha_unavailable` | Could not reach Cloudflare. Try again shortly. |
| 500 | `internal_error` | Bug or outage. Generic by design. |

Never show a raw `code` to users; map to friendly text. Do not distinguish "email exists" from "email does not exist" anywhere in the UI: the backend deliberately does not.

### Cookie

One cookie, set on sign-in, holds the session:

- Name: `__Host-mssn_session` in production, `mssn_session` in development.
- `HttpOnly` (JavaScript cannot read it), `Secure` in production, `SameSite=Lax`, `Path=/`, **no `Domain`** (host-only; the `__Host-` prefix makes browsers enforce all of this).
- Lifetime 7 days, sliding: the backend extends it on use (at most once a day). A signed-in user who visits at least weekly stays signed in.
- The frontend never reads or stores it. To know whether someone is signed in, call `GET /api/me` (401 means no).

### CSRF

Every `POST`, `PUT`, `PATCH`, `DELETE` must carry an `Origin` header that is in the backend's `TRUSTED_ORIGINS`; otherwise `403 invalid_origin`. Browsers do this on their own. Server-to-server calls from your own code must set `Origin` explicitly.

### Rate limits

Strict, per IP and per email address, stored in Postgres, with growing waits after repeated failures (always capped, never permanent). Any limited call returns `429`, code `rate_limited`, and a `Retry-After` header in seconds. Roughly: sign-in 8 tries per account per address per 15 minutes; sign-up 5 per email per hour; reset request and resend 3 per email per hour. Show "try again in N minutes" using `Retry-After`.

## Endpoints

All paths are relative to the site origin. "Auth" means a signed-in, email-confirmed member (the cookie).

### `POST /api/auth/register`

Creates the account and the member profile in one step, then emails a confirmation link. Needs **`X-Turnstile-Token`**.

Request:

```json
{
  "fullName": "Aisha Bello",
  "email": "aisha@example.com",
  "password": "at-least-8-characters",
  "confirmPassword": "at-least-8-characters",
  "matricNumber": "2022000123",
  "faculty": "Engineering and Technology",
  "department": "Computer Engineering",
  "level": "300",
  "gender": "female",
  "residentialArea": "Under G"
}
```

Rules (identical to the frontend's schemas, enforced again here):

| Field | Rule |
| --- | --- |
| `fullName` | 3 to 120 characters; letters (any script), spaces, `'` `.` `-` only. |
| `email` | Valid email, any provider. Trimmed and lower-cased by the server. **Disposable and temporary email domains are refused** (`validation_error` on `email`). |
| `password` | 8 to 128 characters; not a very common password. |
| `confirmPassword` | Optional; if sent it must equal `password`. |
| `matricNumber` | Exactly 10 digits starting with the year of entry (2000 up to this year). |
| `faculty` | One of the fixed list in `backend/src/domain/academics.ts` (the same list as `frontend/lib/content/academics.ts`). |
| `department` | 2 to 100 characters; letters, digits and `' & . , ( ) -`. |
| `level` | `"100"` `"200"` `"300"` `"400"` `"500"` `"600"` |
| `gender` | `"male"` or `"female"` |
| `residentialArea` | One of: `On-campus hostel`, `Under G`, `Stadium`, `Adenike`, `Aroje`, `California`, `Other` |

Response `200`:

```json
{ "status": "ok", "message": "If this email can be registered, we have sent a confirmation link to it." }
```

**Always** this response for a valid submission, whether the email is new, already registered, or the matric number is already taken. Do not tell the user their account exists. Show: "Check your email to confirm your address." The only difference is the email: a new account gets a confirmation link; an existing account holder gets a notice; a clashing submission gets a vague "could not complete your registration" message. The profile starts as `unverified`.

Errors: `validation_error` (400), `captcha_failed` (400), `captcha_unavailable` (503), `rate_limited` (429), `invalid_origin` (403).

### `GET /api/auth/verify-email?token=...`

The link in the confirmation email (valid 24 hours). The browser follows it; the backend marks the email confirmed and redirects (302) to `/login?verified=1`, or on failure to `/login?error=<CODE>` (`INVALID_TOKEN`, `TOKEN_EXPIRED`, `USER_NOT_FOUND`), never with both. No fetch is needed from the frontend, and it does not sign anyone in. The token is a signed, expiring value rather than a stored one-time code, so opening the same link again within 24 hours just repeats the confirmation of an already confirmed email.

### `POST /api/auth/send-verification-email`

Request a new confirmation link. No Turnstile token.

Request `{ "email": "aisha@example.com" }` → `200 { "status": "ok", "message": "If that address has an unconfirmed account, we have sent a new link." }` regardless of whether the address exists. Errors: `validation_error`, `rate_limited`.

### `POST /api/auth/sign-in/email`

Request `{ "email": "...", "password": "..." }`. No other fields are used.

- `200 { "status": "ok" }` and the session cookie is set. The body carries no token or user data; call `GET /api/me` for the profile.
- `401 invalid_credentials`: wrong email or password (same answer for an unknown email).
- `403 email_not_verified`: password was right but the email is not confirmed. Show "Confirm your email first" with a "Resend link" button calling `send-verification-email`.
- `429 rate_limited`.

### `POST /api/auth/sign-out`

Body `{}`. Ends the current session and clears the cookie. `200 { "status": "ok" }`.

### `POST /api/auth/request-password-reset`

Needs **`X-Turnstile-Token`**. Request `{ "email": "..." }` → `200 { "status": "ok", "message": "If that email has an account, we have sent a reset link." }` whether or not the account exists. The email links to `/reset-password?token=...` (valid 1 hour, single use). Errors: `validation_error`, `captcha_failed`, `captcha_unavailable`, `rate_limited`.

### `POST /api/auth/reset-password`

Request `{ "token": "<from the link>", "newPassword": "..." }`. `200 { "status": "ok" }`: the password is changed and **every session of that account is signed out**. Then send the user to `/login`. Errors: `invalid_token` (used, expired or wrong), `validation_error` (weak password).

### `POST /api/auth/change-password` (auth)

Request `{ "currentPassword": "...", "newPassword": "..." }` (the new one must differ). `200 { "status": "ok" }`; **all other sessions are signed out**, the current one stays signed in (a fresh cookie is set). Errors: `invalid_password`, `validation_error`, `rate_limited`.

### `GET /api/auth/sessions` (auth)

```json
{
  "sessions": [
    { "id": "…", "createdAt": "2027-01-01T10:00:00.000Z", "expiresAt": "2027-01-08T10:00:00.000Z", "userAgent": "Mozilla/5.0 …", "current": true }
  ]
}
```

No tokens or IP addresses are returned. `id` is only for revoking.

### `DELETE /api/auth/sessions/:id` (auth)

Signs out one session. `200 { "status": "ok" }`; `404` if it is not one of the caller's. Revoking the current session also clears the cookie.

### `POST /api/auth/sign-out-all` (auth)

Body `{}`. Ends every session of the account, including this one, and clears the cookie. `200 { "status": "ok", "revoked": 3 }`.

### `GET /api/me` (auth)

The signed-in member's profile, roles and verification status, and nothing else:

```json
{
  "profile": {
    "fullName": "Aisha Bello",
    "matricNumber": "2022000123",
    "faculty": "Engineering and Technology",
    "department": "Computer Engineering",
    "level": "300",
    "gender": "female",
    "residentialArea": "Under G"
  },
  "roles": ["welfare"],
  "verificationStatus": "unverified"
}
```

`roles` is empty for ordinary members. `401` means not signed in: this is the call to use to decide between the portal and `/login`.

### Admin (auth + role)

All require a super admin session (`403 forbidden` otherwise), and every successful change is written to the audit log. `:matric` is the member's 10-digit matric number.

| Call | Body | Does |
| --- | --- | --- |
| `PUT /api/admin/members/:matric/roles/:role` | `{}` | Grants a role. `:role` is `super_admin`, `pro`, `general_secretary`, `financial_secretary`, `director_of_studies`, `madrasah_coordinator`, `welfare`, `dawrah_organizer`, `golden_ink_editor`, `library_reviewer`, `portal_tester`, `cbt_editor` or `ticket_checker` (`ROLE_KEYS` in `routes/admin.ts`). Idempotent. |
| `DELETE /api/admin/members/:matric/roles/:role` | none | Revokes a role. `409 last_super_admin` if it would remove the last super admin. |
| `PUT /api/admin/members/:matric/verification` | `{ "status": "verified" }` or `"unverified"` | Confirms (or withdraws confirmation of) the member's matric number. |

Each returns `{ "status": "ok" }`, or `404` for an unknown matric number, `400` for a bad `:matric`/`:role`/`status`.

Reads for the admin dashboard (same roles: super admin, or `VERIFIER_ROLES` for the member routes):

| Call | Returns |
| --- | --- |
| `GET /api/admin/members?status=unverified\|verified\|all&q&limit&offset` | `{ members, count }`. `status` defaults to `unverified`, listed oldest first (the verification queue); otherwise newest first. `q` that is all digits matches a matric number prefix, anything else part of the name. |
| `GET /api/admin/members/:matric` | `{ member }`, or `404`. |
| `GET /api/admin/admins` | `{ admins }`: every member holding a role, by name, each with `adminSince` (first role granted) and `lastSignInAt` (newest live session, or `null`). Super admin only. |

A member here is `{ matricNumber, fullName, email, faculty, department, level, gender, verificationStatus, registeredAt, roles }`.

## Flows

### Sign-up

1. Show the form with the Turnstile widget. Validate fields client-side for UX.
2. `POST /api/auth/register` with the token in `X-Turnstile-Token`. On `validation_error`, map `issues[].path` to fields.
3. On `200`, show "Check your email" (always, same text). Reset the widget either way.
4. The user clicks the link → `/login?verified=1` → show "Email confirmed, you can sign in".

### Sign-in

1. `POST /api/auth/sign-in/email`. On `200`, call `GET /api/me` and route to the portal.
2. `403 email_not_verified` → offer the resend button. `429` → show the wait from `Retry-After`.

### Forgot password

1. Form with Turnstile → `request-password-reset` → always show "If that email has an account, we have sent a link".
2. Link opens `/reset-password?token=…` → form → `reset-password` → on `200` go to `/login`; on `invalid_token` offer to request a new link.

### Guarding portal pages

Call `GET /api/me` from the browser when the portal loads. `401` → `/login`. Treat `verificationStatus !== "verified"` as "membership not confirmed yet": show the portal shell with a banner, and expect dues, CBT and hostel-request routes (and certificates, when they exist) to answer `403 member_not_verified` until an admin verifies the member.

## Roles and verification

- A new member has **no role** and `verificationStatus: "unverified"`.
- `verificationStatus` becomes `"verified"` only when a super admin confirms the matric number through the admin endpoint. Sensitive data (dues, CBT, hostel requests, certificates) is released only to verified members; the backend enforces this per route, the frontend only reflects it.
- Roles (one per admin-dashboard office: `super_admin`, `pro`, `general_secretary`, `financial_secretary`, `director_of_studies`, `madrasah_coordinator`, `welfare`) are granted and revoked only by a super admin. The first super admin is created from the command line with `npm run admin:create -- --email <address>` (the person registers and confirms their email first); there is no HTTP route for it.
- `portal_tester` opens no route here. While the member portal is still closed to the public, the frontend opens it for members holding `portal_tester` or `super_admin` (`frontend/lib/auth/portal-gate.ts`); everyone else gets a 404. Super admins grant it at `/organizer/portal/access`.
- What to do when two people claim one matric number: [matric-conflicts.md](matric-conflicts.md).

### The audit log

- `GET /api/admin/audit?scope&role&q&from&to&limit&offset` (super admin): newest first, `{ entries: [{ timestamp, action, targetType, targetId, detail, actor: { name, matricNumber, roles } | null }], count }`. `from`/`to` are Lagos days, inclusive. `scope=staff` (the default) leaves out what members do themselves (sign-ins, profile edits, payments); `scope=all` includes it. IP hashes are never returned.
- `POST /api/admin/audit` (any staff role): `{ action, target }`, for the admin dashboard to record something the backend can't see, such as a CSV export. Stored as `dashboard.event`. Changes the backend makes are audited by their own routes and must not be sent here.
