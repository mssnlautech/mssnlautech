# Golden Ink submissions

The Golden Ink Essay Competition form on `/events/golden-ink` and the organisers' export. Essays are
stored in a Cloudflare R2 bucket; the database holds each entry's details and the file's key. The
browser uploads straight to R2 with a short-lived signed URL, so file bytes never pass through
Netlify or this API.

Rules (deadline, categories, file types, 5 MB limit) are in `src/domain/golden-ink.ts`. Keep them in
step with `frontend/lib/content/golden-ink.ts`.

## Entrant routes (public)

Both sit behind the proxy secret and the Origin check like every other route. No account is needed.

### `POST /api/golden-ink/submissions`

```json
{
  "fullName": "Aisha Bello",
  "matricNumber": "2024000123",
  "email": "aisha@example.com",
  "category": "freshers",
  "question": 2,
  "confirmOriginal": true,
  "file": { "name": "essay.docx", "size": 48213 },
  "admissionLetter": { "name": "Screenshot.png", "size": 120000 },
  "turnstileToken": "..."
}
```

- `category` is `freshers` (100 Level) or `main` (200 Level and above); `question` is 1, 2 or 3 within that category.
- `matricNumber` is required for `main`. For `freshers` it is optional (blank or left out becomes `null`), since many have none yet and the receipt shows they are students. An entry without one is limited by its email alone, and staff see `matricNumber: null`.
- `file.name` must end in `.pdf`, `.doc` or `.docx`; `file.size` is at most 5 MB.
- `admissionLetter` is a Freshers entrant's **acceptance fee receipt**: a screenshot or photo
  (`.jpg`, `.jpeg`, `.png`, `.webp`, `.heic`, `.heif`) or a `.pdf`, at most 5 MB. Required when
  `category` is `freshers`; 200 Level and above need only their matric number. One sent with a
  `main` entry is still accepted, because the form live until 25 Dec 2026 asked everyone for a
  document (then an admission letter). The field keeps its first name, as does the stored file kind
  `admission_letter`.
- Limited to 15 attempts an hour per address, then Turnstile is verified (fail closed).

Answers `200` with where to upload:

```json
{
  "id": "<uuid>",
  "upload": { "method": "PUT", "url": "https://...", "headers": { "content-type": "application/pdf" } },
  "uploads": {
    "essay": { "method": "PUT", "url": "https://...", "headers": { "content-type": "application/pdf" } },
    "admissionLetter": { "method": "PUT", "url": "https://...", "headers": { "content-type": "image/png" } }
  },
  "expiresInSec": 600
}
```

The browser must `PUT` each file to its URL with exactly those headers within 10 minutes. `upload`
is the essay again, for the older form; `uploads.admissionLetter` is `null` when no receipt was sent.
The receipt is stored next to the essay, its key ending in `-acceptance-receipt.<ext>` (older
entries' admission letters end in `-admission-letter.<ext>`).

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `validation_error`, `captcha_failed` | Bad field (see `issues`) or failed security check. |
| 403 | `submissions_closed` | Past the deadline. |
| 409 | `already_submitted` | A finished entry exists for this email or matric number. |
| 429 | `rate_limited` | Too many attempts from this address. |
| 503 | `golden_ink_unavailable` | The `R2_` variables are not set. |

An entry whose upload never finished is not an entry: submitting again with the same email or
matric number reuses the row and issues a new upload URL.

### `POST /api/golden-ink/submissions/:id/complete`

Called after the uploads. The API checks the essay (and the acceptance fee receipt, if one was declared)
exist in R2 and are within the size limit, marks the entry `received` and emails a confirmation.
Safe to repeat. `409 upload_missing` if a file was not uploaded; `413 file_too_large` (and the
object is deleted) if one is over 5 MB.

## Organiser routes (signed in)

For members holding `super_admin`, `pro`, `general_secretary` or `golden_ink_editor`
(`GOLDEN_INK_STAFF_ROLES` in `src/routes/golden-ink.ts`). The frontend page is
`/organizer/golden-ink`, which works while the member portal is off; `/portal/golden-ink` shows the
same list inside the member portal when it is on.

### Giving the editor-in-chief access

1. The editor creates an account at `/register` (with the portal off this is the organizer
   sign-up) and confirms their email.
2. A super admin opens `/organizer/golden-ink/access`, searches for the editor by name, email or
   matric number and chooses **Grant access**. This adds only the `golden_ink_editor` role
   (migration `0016_golden_ink_editor_role`), not general admin access.
3. The editor signs in at `/login` and lands on `/organizer/golden-ink`: every entry per category,
   **Export CSV** and a **Download** link per essay. **Remove access** on the same page takes it
   away again.

| Route | Answer |
| --- | --- |
| `GET /api/admin/golden-ink/submissions` | Every finished entry: name, matric number, email, category, question, status, time, file name and size, and `admissionLetter`: the acceptance fee receipt (`{ filename, sizeBytes }`, or `null` when there is none). |
| `GET /api/admin/golden-ink/submissions.csv` | The same as a CSV download (opens in Excel and Google Sheets). |
| `GET /api/admin/golden-ink/submissions/:id/file` | `{ "url": "..." }`: a link to that essay, valid for 5 minutes. Add `?kind=admission_letter` for the acceptance fee receipt. |

## Export command (no website sign-in needed)

For when the member portal is off, or for a bulk copy. From `backend/`, with `DATABASE_URL` (the
pooled `mssn_app` URL) and the four `R2_` variables in `backend/.env.local`; nothing else is needed:

```sh
npm ci                                        # first time only
npm run golden-ink:export                     # golden-ink-submissions-<date>.csv in the current folder
npm run golden-ink:export -- --files essays   # also saves every essay into essays/freshers and essays/main
npm run golden-ink:export -- --out entries.csv
```

- The CSV opens in Excel and Google Sheets. Its last two columns are download links per essay and
  per acceptance fee receipt that work for 7 days; run the command again for fresh links.
- `--files` saves the receipts next to the essays and skips files already downloaded, so
  re-running only fetches new entries.
- Read-only: it never changes the database or the bucket. The terminal shows counts and paths only.
- The CSV holds names, emails and matric numbers: share it only with the organisers.

Essays are also browsable in the Cloudflare dashboard (R2, the bucket, `golden-ink/2026/<category>/`).
Each object is named `<matric>-<name>-<random>.<ext>` (`<name>-<random>.<ext>` for a Fresher without a matric number), and the CSV's last column is the same key.

## Cloudflare R2 setup

1. **Bucket.** Cloudflare dashboard, R2, Create bucket (for example `mssn-golden-ink`). Leave public access off.
2. **CORS.** Bucket, Settings, CORS policy. Paste this with the site's real origin:

   ```json
   [
     {
       "AllowedOrigins": ["https://mssnlautech.org"],
       "AllowedMethods": ["PUT"],
       "AllowedHeaders": ["content-type"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

   Add `http://localhost:3000` to `AllowedOrigins` on a separate development bucket only.
3. **API token.** R2, Manage API tokens, Create: permission "Object Read & Write", limited to this bucket. Copy the access key id and secret access key (shown once).
4. **Variables on the backend host:** `R2_ACCOUNT_ID` (the 32-character id on the R2 overview page), `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`. All four or none; with none, the routes above answer 503 and nothing else changes.
5. **Migrations.** `npm run db:migrate` applies `0007` and `0008`. `0008` adds required columns, so it fails if `golden_ink_submissions` already has rows (a seeded development database): delete those rows first.

Check after deploying: submit a test entry on the page, confirm the email arrives, find it on
`/portal/golden-ink` and download the file.
