# Portal API

The member portal's routes: GPA, profile, hostel, events and tickets, CBT, dues and payments. The conventions are the ones in [auth-api.md](auth-api.md):

- The browser calls same-origin `/api/*` through the Next proxy, which adds the proxy secret. Server components call `BACKEND_URL` with the session cookie, like `lib/auth/session.ts` does.
- Every `POST`/`PUT`/`PATCH`/`DELETE` needs the site's `Origin` (browsers send it on their own).
- Errors are always `{ error: { code, message, issues? }, requestId }`. `message` is safe to show. `400 validation_error` has `issues: [{ path, message }]` per field.
- Every route here needs a signed-in member with a confirmed email (`401 unauthorized` otherwise). Routes marked **verified** also need an admin to have confirmed the matric number (`403 member_not_verified` otherwise). The page should say "your membership is awaiting confirmation", not "access denied".
- Money is always integer **kobo** (`amountKobo`). Divide by 100 for naira. Times are ISO 8601 strings in UTC; show them in WAT.

Contents: [Profile](#profile) · [GPA](#gpa) · [Hostel](#hostel) · [Events and tickets](#events-and-tickets) · [CBT](#cbt) · [Dues and payments](#dues-and-payments) · [Staff routes](#staff-routes) · [Frontend wiring](#frontend-wiring)

## Profile

### `GET /api/me`

Now also returns `email`:

```json
{ "profile": { "fullName": "...", "matricNumber": "2022000001", "faculty": "...", "department": "...", "level": "300", "gender": "female", "residentialArea": "Under G" },
  "email": "aisha@example.com", "roles": [], "verificationStatus": "unverified" }
```

### `PATCH /api/me/profile`

Any of `fullName`, `faculty`, `department`, `level`, `gender`, `residentialArea`, with the same rules as registration. Send only what changed (sending everything is fine too).

- `200 { profile }`: the updated profile.
- `400 validation_error`: also when nothing at all was sent.
- `403 field_locked`: the member is verified and tried to change `fullName` or `gender`. Once an admin has confirmed a member, those go through the General Secretary, like the matric number. Show those two fields read-only for verified members.

The matric number and verification status are never changed here, even if sent.

## GPA

### `GET /api/gpa`

`200 { gpa: null }` until the first save, then:

```json
{ "gpa": { "cgpa": 3.62, "target": 4, "scale": 5, "unitsCompleted": 96,
           "planner": { "courses": [{ "id": "k3j2", "code": "MTH 201", "units": 3, "grade": "A" }] },
           "updatedAt": "2026-11-01T10:00:00.000Z" } }
```

### `PUT /api/gpa`

Saves the whole record: `{ cgpa, target, unitsCompleted, planner? }`.

- `cgpa`, `target`: 0 to 5, rounded to 2 decimals. `unitsCompleted`: whole number 0 to 400.
- `planner`: `{ courses: [...] }` or `null`, at most 40 courses. Each course: `id` (letters, digits, `-`, `_`; up to 40), `code` (letters, digits, spaces; up to 20; may be empty), `units` (0 to 12), `grade` (`A` to `F`, or `""`).
- `200 { gpa }`. `400 validation_error`.

This replaces the planner's `localStorage` copy ("Saved on this device only"). A sensible client keeps typing local and saves with a debounce (a couple of seconds after the last change) or on blur.

## Hostel

### `GET /api/hostel/requests`

The member's requests, newest first (up to 20). The first one is the current request.

```json
{ "requests": [{ "reference": "HR-1A2B3C4D5E", "submittedAt": "...", "preferredArea": "Under G", "roomType": "Self-contain",
                 "budgetLabel": "₦100,000 – ₦200,000", "moveIn": "asap", "notes": "Near Engineering", "status": "matched",
                 "match": { "hostelName": "Al-Barakah Lodge", "area": "Adenike", "contact": "Mr Adewale, 0803 000 0000" } }] }
```

`match` is only there when `status` is `matched`. Statuses: `submitted`, `reviewing`, `matched`, `closed`, as in the page brief.

### `POST /api/hostel/requests` (verified)

```json
{ "preferredArea": "Under G", "roomType": "Self-contain", "budget": "100k-200k", "moveIn": "asap", "whatsapp": "0803 123 4567", "notes": "optional" }
```

- `preferredArea`, `roomType`: the labels from `lib/content/hostels.ts`. `budget`, `moveIn`: the option **values** (`under-100k`, `asap`, ...). The backend stores the budget's label.
- `whatsapp`: a Nigerian mobile number in any usual form. Spaces, dashes and brackets are ignored, and it is stored as `+234...`. `notes`: optional, up to 500 characters.
- `201 { request }`.
- `409 request_open`: the member already has a `submitted` or `reviewing` request. Show that request instead of the form.
- The member's own view never includes the phone number; only Welfare sees it.

The option lists exist twice, in `backend/src/domain/hostel.ts` and `frontend/lib/content/hostels.ts`. Change both together.

## Emergency assistance

### `GET /api/emergency/requests`

The member's requests, newest first (up to 20). The first one is the current request.

```json
{ "requests": [{ "reference": "EMG-1A2B3C4D5E", "submittedAt": "...", "type": "medical", "details": "...", "amountRequestedNaira": 12000,
                 "status": "approved", "decision": { "note": "We'll cover the drug bill with the health centre.", "amountApprovedNaira": 10000, "decidedAt": "..." } }] }
```

`type` is one of `financial_hardship`, `medical`, `accommodation`, `bereavement`, `other` (the portal shows its own labels). `status` is `pending`, `approved` or `declined`; `decision` is only there once decided. The member never sees who decided.

### `POST /api/emergency/requests` (verified)

```json
{ "type": "medical", "details": "At least 20 characters, up to 2,000.", "amountNaira": 12000, "phone": "0803 123 4567" }
```

- `amountNaira`: optional whole naira, 1 to 1,000,000. `phone`: a Nigerian mobile, stored as `+234...`, only Welfare sees it.
- `201 { request }`. `409 request_open`: the member already has a pending request.
- When Welfare decides, the member gets an email that says only that there is an update (no details), linking to `/portal/emergency`.

## Counseling

Anonymous to staff by design. A thread stores a keyed hash of the member, never their id (see `domain/counseling.ts`), and nothing the member does here is audited. Welfare's replies come from "the Welfare Directorate". No email is sent on a reply: the backend can't tell who to send it to.

### `GET /api/counseling/threads`, `GET /api/counseling/threads/:reference`

The member's threads, most recently active first (up to 20), each with its messages. Someone else's reference answers `404`.

```json
{ "threads": [{ "reference": "CNS-1A2B3C4D5E", "topic": "academic_stress", "counselorPreference": "sister", "status": "responded",
                "openedAt": "...", "updatedAt": "...", "messages": [{ "from": "member", "text": "...", "at": "..." }, { "from": "welfare", "text": "...", "at": "..." }] }] }
```

`topic` is one of `academic_stress`, `family`, `faith`, `relationships`, `mental_health`, `financial`, `other`. `counselorPreference` is `brother`, `sister` or `null`. `status` is `open` (waiting for Welfare), `responded` or `closed`.

### `POST /api/counseling/threads` (verified)

`{ "topic": "academic_stress", "counselorPreference": "sister", "message": "At least 10 characters, up to 3,000." }`. `201 { thread }`. `409 too_many_open_threads` with three threads not yet closed.

### `POST /api/counseling/threads/:reference/messages` (verified)

`{ "text": "..." }` (1 to 3,000 characters). Reopens a closed thread and puts it back in Welfare's open list. `201 { thread }`.

## Events and tickets

Event pages stay in `frontend/lib/content/events.ts`. The backend only holds what ticketing needs, linked by `slug`. An admin publishes those details with `PUT /api/admin/events/:slug` (see [Staff routes](#staff-routes)). Until that's done for an event, its registration routes answer `404`.

### `GET /api/events/:slug`

```json
{ "event": { "slug": "...", "title": "...", "startsAt": "...", "venue": "...", "capacity": 200, "seatsLeft": 13, "registrationOpen": true },
  "ticket": { "code": "T-0123456789ABCDEF", "status": "valid" } }
```

`capacity` and `seatsLeft` are `null` when there's no limit. `ticket` is `null` when the caller isn't registered.

### `POST /api/events/:slug/registration`

No body. `201 { ticket }` for a new ticket (it is also emailed), or `200 { ticket }` if the member already has one, which is the same ticket again.

- `409 event_full`.
- `409 registration_closed`: the event has started, or the PRO closed registration.
- `404`: no such event, or it hasn't been published for ticketing.

The seat count is checked under a lock, so the last seat can't be sold twice. A member who cancels and registers again gets their old code back.

### `DELETE /api/events/:slug/registration`

Gives the seat back. `200`, or `404` if there's no valid ticket. A checked-in ticket can't be cancelled.

### `GET /api/tickets`, `GET /api/tickets/:code`

The caller's live tickets (soonest first), or one of them:

```json
{ "ticket": { "code": "T-...", "status": "valid", "checkedInAt": null, "eventSlug": "...", "eventTitle": "...", "startsAt": "...", "venue": "..." } }
```

Codes are case-insensitive. Someone else's code answers `404`, the same as a code that doesn't exist. The QR code carries `MSSNLAUTECH:TICKET:` and the code (`frontend/lib/ticketing.ts`), which the door's scanner reads back.

## CBT

All CBT routes are for **verified** members. A test's public `id` is its slug.

### `GET /api/cbt/tests`, `GET /api/cbt/tests/:id`

Published tests, in the `CbtTestSummary` shape from `frontend/lib/cbt/types.ts`, plus `closesAt` and `singleAttempt`:

```json
{ "tests": [{ "id": "mth101-mock", "kind": "tutorial", "title": "Mock CBT", "courseCode": "MTH101", "description": "...",
              "opensAt": "...", "closesAt": null, "durationMinutes": 60, "questionCount": 40, "singleAttempt": true,
              "subjects": ["Algebra", "Sets"] }] }
```

### `POST /api/cbt/tests/:id/attempts`

Starts an attempt, or resumes the running one. `201` (new) or `200` (resumed):

```json
{ "attempt": { "id": "<uuid>", "testId": "mth101-mock", "status": "in_progress", "startedAt": "...", "expiresAt": "...", "tabSwitches": 0 },
  "questions": [{ "id": "<uuid>", "subject": "Algebra", "type": "mcq", "prompt": "...", "options": [{ "id": "b", "text": "5" }] }],
  "answers": { "<question uuid>": "b" } }
```

- Questions are drawn at random from the bank, without answers. Options are shuffled per attempt, and a resumed attempt shows the same order. `answers` holds what was saved so far.
- **The timer counts down to `expiresAt`, which the server set.** Don't compute it from `durationMinutes` on the client. It never goes past the test's `closesAt`.
- `409 test_not_open` / `409 test_closed`: outside the test's window.
- `409 attempt_used`: a single-attempt test already taken.
- `409 attempt_in_progress`: two starts raced; fetch the attempt instead.
- `409 test_not_ready`: the bank is too small (staff problem).

### `PUT /api/cbt/attempts/:attemptId/answers`

`{ "answers": { "<question uuid>": "b" }, "tabSwitches": 1 }`. Saves progress so a refresh or dropped connection loses nothing. Send it as answers change (debounced) and when `tabSwitches` goes up. Answers are at most 200 characters. Ids not in the attempt are ignored.

- `200 { status, expiresAt }`.
- `409 attempt_closed`: time is up. Submit instead.

### `POST /api/cbt/attempts/:attemptId/submit`

`{ "answers": {...}, "tabSwitches": 2, "reason": "manual" | "time" | "tabs" }`. Grades the **stored** question list (the client no longer sends `questionIds`) and returns:

```json
{ "result": { "attemptId": "...", "testId": "...", "correct": 31, "total": 40, "percent": 78,
              "perSubject": [{ "subject": "Algebra", "correct": 8, "total": 10 }],
              "review": [{ "id": "...", "subject": "...", "prompt": "...", "yourAnswer": "5", "correctAnswer": "5", "isCorrect": true, "explanation": "..." }],
              "reviewAvailableAt": null, "tabSwitches": 2, "elapsedSeconds": 1840, "reason": "manual" } }
```

- Answers arriving more than 30 seconds after `expiresAt` are ignored. The answers saved in time are graded, with `reason: "time"`.
- Submitting twice returns the same result.
- **Hidden review:** for a single-attempt test with a closing time, `review` is `[]` and `reviewAvailableAt` says when answers and explanations appear. This stops early finishers passing them on. The score is shown straight away.

### `GET /api/cbt/attempts`, `GET /api/cbt/attempts/:attemptId`

The caller's attempts, newest first (id, test, status, score). One attempt answers either the in-progress shape above (questions and saved answers) or `{ result }`. An attempt left past its deadline is closed and graded when it is next read.

## Dues and payments

Online payment is through **Paystack**. Without `PAYSTACK_SECRET_KEY` on the backend, `onlinePayment` is `false` and checkout answers `503 payments_unavailable`; everything else works.

### `GET /api/dues` (verified)

```json
{ "current": { "session": "2026/2027", "amountKobo": 200000, "status": "unpaid", "paidAt": null },
  "history": [{ "reference": "MSSN-...", "receiptReference": "RCP-2026-1A2B3C4D", "kind": "dues", "description": "Annual dues 2026/2027",
                "amountKobo": 200000, "status": "succeeded", "paidAt": "...", "createdAt": "..." }],
  "onlinePayment": true }
```

`current` is `null` until an admin sets the session's dues. `status` is `unpaid`, `paid` or `waived`. `history` lists successful payments of every kind.

### `POST /api/dues/checkout` (verified), `POST /api/payments/sadaqah/checkout`

No body for dues. Sadaqah takes `{ "amountNaira": 1500 }` (whole naira, 100 to 1,000,000) and needs only a signed-in member. Both answer `200 { reference, authorizationUrl }`. Send the browser to `authorizationUrl`.

- `409 already_paid`, `409 no_dues`.
- `502 payment_provider_error`: Paystack couldn't be reached. Try again.
- `503 payments_unavailable`.

### Coming back from Paystack

Paystack returns the payer to `/portal/dues?reference=MSSN-...` (it adds `trxref` too). That page calls:

### `GET /api/payments/:reference`

`200 { payment }`, in the shape of a history entry. If the payment is still `pending`, the backend asks Paystack first, so it is usually `succeeded` by the time this answers. Show "confirming your payment..." while it's still `pending` and poll a few times. The webhook settles it anyway. A receipt email goes out once, whichever path records the payment first.

### `GET /api/payments`

All of the caller's payments, any status, newest first.

PDF receipts aren't generated. The receipt email plus `receiptReference` in the history are the receipt for now.

### The webhook

`POST /api/payments/paystack/webhook` is for Paystack only. It needs no proxy secret or `Origin`. It is believed only if its `x-paystack-signature` (HMAC-SHA512 of the raw body under the secret key) is valid. A `charge.success` for a different amount or currency than was charged marks the payment `failed`, not paid. Each event is stored once (replays are ignored) and without the payer's customer or card details. Set it up in the Paystack dashboard: [production-checklist.md](production-checklist.md#9-paystack).

## Staff routes

Each section's roles live in one constant in the route file, so widening access is a one-line change.

| Route | Who | What |
| --- | --- | --- |
| `GET /api/admin/hostel/requests?status=open\|all\|submitted\|reviewing\|matched\|closed&limit&offset` | welfare, super admin | Open requests oldest first (others newest first), each with `whatsapp`, `updatedAt` and the member's name, matric, gender, level and department; plus `counts` per status |
| `GET /api/admin/hostel/requests/:reference` | welfare, super admin | One request, as in the list. `404` if there is none |
| `PATCH /api/admin/hostel/requests/:reference` | welfare, super admin | `{ status: "reviewing" }`, `{ status: "matched", match: { hostelName, area, contact } }` or `{ status: "closed" }`. A match emails the member. `closed` is final (`409 invalid_transition`). Audited |
| `GET /api/admin/emergency/requests?status=pending\|decided\|approved\|declined\|all&limit&offset` | welfare, super admin | Pending oldest first, others newest first, each with `phone`, `updatedAt`, the member's name, matric, gender, level and department, and `decision.by` (who decided); plus `counts` per status |
| `GET /api/admin/emergency/requests/:reference` | welfare, super admin | One request, as in the list |
| `PATCH /api/admin/emergency/requests/:reference` | welfare, super admin | `{ status: "approved", note, amountApprovedNaira? }` or `{ status: "declined", note }`. The note (10 to 1,000 characters) is shown to the member. Final: `409 already_decided`. Emails the member that there's an update. Audited (decision only) |
| `GET /api/admin/counseling/threads?status=open\|responded\|closed\|all&limit&offset` | welfare, super admin | Open threads longest-waiting first, others most recent first, with `counselorId`; no messages, and never who asked. Plus `counts` |
| `GET /api/admin/counseling/threads/:reference` | welfare, super admin | One thread with its messages; Welfare replies carry `by`, the colleague who posted it |
| `POST /api/admin/counseling/threads/:reference/messages` | welfare, super admin | `{ text }` (10 to 3,000): reply as the Directorate. Sets `responded`, reopening a closed thread. Audited (thread id only) |
| `PATCH /api/admin/counseling/threads/:reference` | welfare, super admin | `{ counselorId }` to route (`409 counselor_unavailable` for a counselor not taking new threads, unless already routed to them), or `{ status: "closed" \| "open" }`. Reopening goes to `responded` if Welfare wrote last, else `open`. Audited |
| `GET /api/admin/counselors`, `POST /api/admin/counselors`, `PATCH /api/admin/counselors/:id` | welfare, super admin | The counselor list: `{ name, focus?, available? }`. Counselors don't sign in and are never deleted; set `available: false` instead. Audited |
| `GET /api/admin/events` | PRO, super admin, ticket checker | Every event with ticketing, newest first, with `registrationOpen`, `ticketsIssued` (valid + checked in) and `checkedIn`. Ticket checkers read it to pick the event at their door |
| `PATCH /api/admin/events/:slug/registration` | PRO, super admin | `{ open: boolean }`: close registration early, or reopen it. Tickets already issued are kept. Saving ticketing details doesn't change it. Members see `registrationOpen: false` and get `409 registration_closed`. Audited |
| `PUT /api/admin/events/:slug` | PRO, super admin | `{ title, startsAt, venue, capacity? }`: create or update an event's ticketing details. `409 capacity_below_tickets` if capacity would drop below the tickets already issued. Audited |
| `GET /api/admin/events/:slug/tickets` | PRO, super admin | Attendee list |
| `POST /api/admin/tickets/:code/check-in` | PRO, super admin, ticket checker (`CHECKIN_ROLES`) | Optional `{ eventSlug }`: the event at this door. Marks a ticket used and answers who holds it. `409 wrong_event` (the ticket stays valid; `details: { eventSlug, eventTitle }` of the ticket's own event) / `already_checked_in` (`details: { checkedInAt, fullName }`) / `ticket_cancelled`. Audited |
| `GET /api/admin/cbt/tests` | director of studies, madrasah coordinator, CBT editor, super admin (`CBT_STAFF_ROLES`) | Tests of the kinds the caller manages, with `bankSize` and `attempts` |
| `POST /api/admin/cbt/tests` | as above, per kind | `{ slug, kind, title, courseCode?, description, opensAt?, closesAt?, durationMinutes, questionCount, singleAttempt? }`. Created unpublished |
| `PATCH /api/admin/cbt/tests/:id` | as above | Any of those fields (not `slug`/`kind`), plus `isPublished`. `409 bank_too_small` if publishing without enough questions |
| `GET /api/admin/cbt/tests/:id` | as above | The test with its whole bank, answer keys included |
| `POST /api/admin/cbt/tests/:id/questions` | as above | `{ questions: [...] }`, up to 200. MCQ: `{ type: "mcq", subject, prompt, options: ["..."], correct: <index>, explanation }`. Short: `{ type: "short", subject, prompt, accepted: ["..."], explanation }` |
| `PUT` / `DELETE /api/admin/cbt/questions/:questionId` | as above | Edit (graded attempts keep their marks), or delete one nobody has answered (`409 question_in_use`) |
| `GET /api/admin/cbt/tests/:id/attempts` | as above | Results, best first, each with `perSubject: [{ subject, correct, total }]` |
| `POST /api/admin/dues/sessions` | super admin | `{ session: "2026/2027", amountNaira }`. The latest session is the current one. Unpaid dues already raised follow a corrected amount. Audited |
| `GET /api/admin/dues?session` | financial secretary (read-only), super admin | Every verified member's dues for a session (default: the latest): `paid`, or `unpaid` at the session's amount if they never opened their dues page. Waived dues are left out. Also lists `sessions` |
| `GET /api/admin/payments?status&kind&from&to&limit&offset` | financial secretary (read-only), super admin | The ledger with payer names, plus `count` and `totalKobo` for the filter. `from`/`to` are Lagos days (`YYYY-MM-DD`), inclusive |

A director of studies and members given `cbt_editor` (a super admin grants it at `/organizer/cbt/access`) manage `tutorial` tests; the madrasah coordinator manages `madrasah` tests (`CBT_MANAGERS` in `domain/cbt.ts`). A test of the other kind answers `404`, not `403`.

## Frontend wiring

The portal reads these routes; there is no sample data left. Server components read through `frontend/lib/backend.ts` (`backendGet`) and `frontend/lib/portal/data.ts`, which turns `member_not_verified` into `LOCKED` so pages can say "awaiting confirmation". Browser calls use `apiRequest` from `frontend/lib/api/client.ts`:

| Where | Routes |
| --- | --- |
| `components/portal/payments.tsx` | dues and Sadaqah checkout, and the `?reference=` return (polls `GET /api/payments/:reference`) |
| `components/cbt/cbt-runner.tsx` | start/resume, debounced answer saves, submit |
| `components/portal/cbt-admin.tsx` (`/organizer/cbt`) | the staff routes above: tests, settings and publishing, the question bank, results |
| `components/portal/hostel-form.tsx` (`/portal/hostel`) | `POST /api/hostel/requests`; the page reads `GET /api/hostel/requests` |
| `components/portal/emergency-form.tsx` (`/portal/emergency`) | `POST /api/emergency/requests`; the page reads `GET /api/emergency/requests` |
| `components/portal/counseling-forms.tsx` (`/portal/counseling`) | `POST /api/counseling/threads` and `.../messages`; the pages read the threads |
| `components/portal/gpa-planner.tsx` | `PUT /api/gpa`, debounced |
| `components/portal/profile-forms.tsx` | `PATCH /api/me/profile` |
| `components/events/event-registration.tsx` | `GET /api/events/:slug`, `POST .../registration` on event pages |
| `components/portal/dues-organizer.tsx` | `/organizer/dues`, the treasury's page: `GET /api/admin/dues` (search and filters run in the browser), `GET /api/admin/payments` with a CSV built from every page, and `POST /api/admin/dues/sessions` for super admins. A super admin grants `financial_secretary` at `/organizer/dues/access` |
| `components/portal/events-admin.tsx` | `PUT /api/admin/events/:slug`, `PATCH .../registration` at `/organizer/events` |
| `components/portal/ticket-check-in.tsx` | `POST /api/admin/tickets/:code/check-in` at `/organizer/events/check-in` (camera via `BarcodeDetector` where the browser has it, or a typed code) |


### Running it locally

A Neon dev branch (never production) is enough: put its owner connection strings in `DATABASE_URL` and `DATABASE_URL_UNPOOLED` in `backend/.env.local`, run `npm run db:migrate` and `npm run dev`, and set `BACKEND_URL=http://localhost:10000` in `frontend/.env.local`. Cloudflare's Turnstile test keys work in development (secret `1x0000000000000000000000000000000AA`, site key `1x00000000000000000000AA`). Without a Brevo key no confirmation email arrives, so after registering confirm the account by hand on the dev branch:

```sql
update "user" set email_verified = true where email = 'you@example.com';
update members set verification_status = 'verified' where user_id = (select id from "user" where email = 'you@example.com');
```

Without `BACKEND_URL` (or with the backend down) every portal page shows the error page, not the sign-in page: "unavailable" is deliberately not treated as "signed out".
