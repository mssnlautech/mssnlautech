# Newsletter API contract

How the site signs people up for the newsletter. Signups use Brevo's **double opt-in**: the backend asks Brevo to email a confirmation link, and the address joins the list only after the link is clicked. The frontend never talks to Brevo and holds no Brevo key.

- [Endpoint](#endpoint)
- [Responses](#responses)
- [What the form must do](#what-the-form-must-do): Turnstile, honeypot, confirmation page
- [Brevo dashboard setup](#brevo-dashboard-setup)
- [Backend configuration](#backend-configuration)
- [Replacing the frontend's server action](#replacing-the-frontends-server-action)
- [Checking inbox placement](#checking-inbox-placement)

## Endpoint

`POST /api/newsletter/subscribe`

The general rules in [auth-api.md](auth-api.md#conventions) apply. The browser calls the site's own origin through the `/api` rewrite, sends `Content-Type: application/json`, and the request needs an `Origin` listed in `TRUSTED_ORIGINS` (browsers add it themselves; a missing or foreign one is refused with `403 invalid_origin`).

Body:

```json
{ "email": "reader@example.com", "website": "", "turnstileToken": "<token from the widget>" }
```

| Field | Rules |
| --- | --- |
| `email` | Required. Trimmed and lower-cased by the backend, at most 254 characters, must be a valid address, disposable domains (and their subdomains) refused with the same list as sign-up. |
| `website` | The honeypot. Always send it, as an empty string. If it is not empty the backend answers with the normal success and does nothing. |
| `turnstileToken` | Required. The Cloudflare Turnstile token, **in the body** for this endpoint (sign-up and reset take it in the `X-Turnstile-Token` header instead). |

What happens, in order: honeypot check, email validation, per-IP limits, Turnstile (fails closed), per-email limits, then the request to Brevo.

## Responses

### Success: `200`

```json
{ "status": "ok", "message": "Thanks! If you are not on the list yet, we have sent you an email to confirm your subscription." }
```

This answer is byte for byte the same for a new address, one already on the list, one that unsubscribed earlier, one Brevo refuses for its own reasons, one that hit its per-email limit, and a honeypot hit. It is also held to a minimum response time (1.5 s) so these cases cannot be told apart by timing. Show `message` as is. Do not tell the person they are subscribed: they are not until they click the link.

### Errors

Standard error shape (`{ "error": { "code", "message", "issues"? }, "requestId" }`), `message` is safe to show.

| Status | `code` | When | What to show |
| --- | --- | --- | --- |
| 400 | `validation_error` | Bad or disposable email (`issues[0].path` is `email`). | `issues[0].message` under the field. |
| 400 | `captcha_failed` | Turnstile token missing, used or rejected. | Reset the widget, ask them to try again. |
| 403 | `invalid_origin` | Missing or untrusted `Origin`. Means the call was not made from the browser on our site. | Generic error. |
| 429 | `rate_limited` | Too many signups from this IP (3 a minute, 20 an hour). `Retry-After` header in seconds. | `message`. |
| 503 | `captcha_unavailable` | Cloudflare could not be reached. | `message`; try again shortly. |
| 503 | `newsletter_unavailable` | Brevo is down, timed out (5 s), or refused our key or template. | `message` ("try again in a few minutes"). |

Per-email limits (1 email an hour, 3 a day per address) never produce an error: the address simply gets no further email until the window passes, and the answer is the normal success. That is what stops the form being used to flood a stranger's inbox, and a 429 there would reveal that someone had just submitted the address.

## What the form must do

### Turnstile widget

- Render the Turnstile widget (managed mode) in the newsletter form with the public **site key** (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`, the same one the auth forms use). The secret lives only on the backend (`TURNSTILE_SECRET_KEY`).
- Send the widget's token as `turnstileToken` in the JSON body.
- A token works once and expires after about 5 minutes. Reset the widget (`turnstile.reset()`) after every submit, success or failure.
- Locally, use Cloudflare's test keys: site key `1x00000000000000000000AA` with secret `1x0000000000000000000000000000000AA` always pass.

### Honeypot

A text input named `website` that people never see and so never fill, and that naive bots do:

```tsx
<div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
  <label htmlFor="newsletter-website">Leave this field empty</label>
  <input id="newsletter-website" name="website" type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
</div>
```

- Hide it off-screen rather than with `type="hidden"`. `autoComplete="off"` and `tabIndex={-1}` keep browsers' autofill and keyboard users out of it. A filled honeypot is answered with the normal success, so a real person caught by autofill would think it worked. Keep the attributes above.
- Always send it, as `""` when empty.

### Confirmation page

The confirmation link in Brevo's email lands on `NEWSLETTER_CONFIRM_REDIRECT_URL`, a page on our site such as `/newsletter/confirmed`. The frontend must provide it: a static "You're subscribed, jazakallahu khairan" page. It receives no parameters and needs no API call.

## Brevo dashboard setup

Done once per Brevo account. The ids below are the current ones; `.env.example` uses fake placeholders.

1. **Sender domain**: `mssnlautech.org` authenticated (DKIM, DMARC) under Senders, domains and dedicated IPs. Sender `no-reply@mssnlautech.org`.
2. **List**: Contacts → Lists. The newsletter list's id (currently `5`) goes in `BREVO_LIST_ID`.
3. **Double opt-in template**: Campaigns → Templates → New template, and choose the double opt-in confirmation type. Then:
   - Sender `no-reply@mssnlautech.org`.
   - The confirm button's link must be the double opt-in tag **`{{ doubleoptin }}`**. That is Brevo's per-contact confirmation link, and without it nobody can confirm. `{{ params.DOIurl }}` is a different thing: the page the person lands on afterwards (our `redirectionUrl`). It is fine to show it but it does not confirm anything.
   - Avoid other contact-attribute placeholders: the contact does not exist yet when this email goes out, so only fallbacks would show.
   - Activate the template. Its id (currently `1`, shown in the template list) goes in `BREVO_DOI_TEMPLATE_ID`.
   - It must be an **active DOI template**: tagged `optin`, with the confirm button's link set to the **"Double opt-in link"** link type (not a plain URL). A normal template, an inactive one, or one missing the tag or that link type is refused by Brevo with `400 invalid_parameter` "An active DOI template does not exist". That code is not one of the configuration codes below, so the form still answers with the normal success and nobody gets an email; the log line `newsletter signup refused upstream` carries Brevo's message.
4. **API key**: SMTP & API → API keys. One key, held only by the backend (`BREVO_API_KEY`). It is the same key the auth emails use.

The backend calls `POST https://api.brevo.com/v3/contacts/doubleOptinConfirmation` with exactly:

```json
{ "email": "<normalised address>", "includeListIds": [5], "templateId": 1, "redirectionUrl": "<NEWSLETTER_CONFIRM_REDIRECT_URL>" }
```

How the backend treats Brevo's reply:

| Brevo answers | Backend does |
| --- | --- |
| Any 2xx (`201` new contact; `204` has been seen for an existing one) | Success. |
| `401`, `403`, `429`, any `5xx`, a timeout, a network error, or a `400` whose code means our key, account or template is wrong (`unauthorized`, `permission_denied`, `document_not_found`, `missing_parameter`, `account_under_validation`, `not_enough_credits`, ...) | `503 newsletter_unavailable`. The address's hourly allowance is given back so they can retry. |
| Any other `4xx` (for example `duplicate_parameter`, or a refusal tied to the address) | Success, so the reply reveals nothing about the address, and an `error` log line so it gets noticed. |

Only the HTTP status, Brevo's short error code, our request id (`reqId`) and, for a `4xx`, Brevo's `message` are logged. The message has anything email-shaped replaced with `[email]` and is cut to 200 characters. The address, the API key, the request body and the rest of Brevo's reply never are. If signups "succeed" but nobody gets an email, search the logs for `newsletter signup refused upstream` and read its `message`.

Each submission that is answered with the success but sends nothing logs one `info` line with the reason only (no address, no IP): `newsletter dropped: honeypot`, `newsletter dropped: email rate limit` or `newsletter dropped: daily email cap`. The response and its timing floor are the same as a real signup.

## Backend configuration

| Variable | Notes |
| --- | --- |
| `BREVO_API_KEY` | Existing. |
| `BREVO_LIST_ID` | Whole number. |
| `BREVO_DOI_TEMPLATE_ID` | Whole number. |
| `NEWSLETTER_CONFIRM_REDIRECT_URL` | Absolute URL on `APP_URL`'s origin, `https` in production. |
| `MAIL_REPLY_TO_ADDRESS` | Optional. Reply-To on the backend's transactional emails (verification, reset, account notices) and the contact address in the "registration incomplete" email. Does not affect the DOI email, whose reply-to is set in the Brevo template. |

All are validated at boot. A bad value stops the server with a message naming the variable and never its value.

## Replacing the frontend's server action

Today the footer form (`components/site/newsletter-signup.tsx`) posts to a server action, `frontend/lib/newsletter/actions.ts`. That action calls Brevo's contacts API directly with `BREVO_API_KEY`, adds people to the list with no confirmation, and has no bot protection or rate limit. Replace it like this:

1. **Make sure the `/api` proxy rewrite exists** (`frontend/proxy.ts`, which also adds the proxy secret; see [auth-api.md](auth-api.md#1-same-origin-access-through-a-next-rewrite)). The newsletter call goes through it like the auth calls.

2. **Call the endpoint from the browser, not from a server action.** A server action would reach the backend from the Next server. The backend would then see the Next server's IP for every visitor, so they would all share one rate-limit bucket, and the call would carry no browser `Origin`. In `newsletter-signup.tsx`, replace `useActionState(subscribeToNewsletter, ...)` with a submit handler:

   ```ts
   async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
     event.preventDefault();
     const form = new FormData(event.currentTarget);
     setPending(true);
     try {
       const res = await fetch("/api/newsletter/subscribe", {
         method: "POST",
         headers: { "content-type": "application/json" },
         body: JSON.stringify({
           email: String(form.get("email") ?? ""),
           website: String(form.get("website") ?? ""),
           turnstileToken: turnstileToken ?? "",
         }),
       });
       const data = await res.json().catch(() => null);
       if (res.ok) setState({ status: "success", message: data.message });
       else setState({ status: "error", message: data?.error?.issues?.[0]?.message ?? data?.error?.message ?? "We couldn't sign you up just now. Please try again later." });
     } catch {
       setState({ status: "error", message: "We couldn't sign you up just now. Please try again later." });
     } finally {
       setPending(false);
       turnstileRef.current?.reset(); // tokens are single use
     }
   }
   ```

   Add the Turnstile widget and the honeypot input from [What the form must do](#what-the-form-must-do). Keep the client-side zod check for instant feedback if you like; the backend checks everything again.

3. **Change how "enabled" is decided.** `app/(public)/layout.tsx` passes `newsletterConfig() !== null`, which reads the Brevo env vars. Replace it with whether the Turnstile site key is set, e.g. `Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY)`. Update the comment in `components/site/site-footer.tsx` that mentions `newsletterConfig()`.

4. **Delete** `frontend/lib/newsletter/actions.ts` and `frontend/lib/newsletter/config.ts` (and the folder). Search for `subscribeToNewsletter`, `newsletterConfig` and `BREVO` to confirm nothing still uses them.

5. **Add the confirmation page** at the path in `NEWSLETTER_CONFIRM_REDIRECT_URL` (e.g. `app/(public)/newsletter/confirmed/page.tsx`).

6. **Remove the Brevo variables from the frontend**, once the new form is deployed and working:
   - Delete `BREVO_API_KEY` and `BREVO_LIST_ID` from the frontend Render service's environment, and from `frontend/.env.local` and `frontend/.env.example` if present.
   - Redeploy the frontend, then check the built output holds no Brevo key: `grep -r "xkeysib-" frontend/.next` should find nothing.
   - If the key the frontend held is also the backend's key, consider rotating it (create a new key in Brevo, put it in the backend service, delete the old one), so the value that lived in the frontend's environment stops working.

7. **Contacts already on the list** from the old action were added without confirmation. They are unaffected. Decide separately whether to send them a re-permission campaign.

## Checking inbox placement

`npm run mail:test -- you@example.com --confirm` (in `backend/`) sends the real verification email (same template, sender and Reply-To) to one address. Its link carries a dummy token and goes nowhere useful. It refuses to run without `--confirm`, and prints only Brevo's HTTP status and message id. It does not test the DOI email: for that, submit the real form with your address.
