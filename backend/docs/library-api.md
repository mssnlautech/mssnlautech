# Materials library

Course materials (lecture notes, slides, past questions, assignments) that members share for each
course. Files live in the same Cloudflare R2 bucket as Golden Ink essays, under `library/`; the
database holds each material's details. The browser uploads straight to R2 with a short-lived
signed URL, and the server then reads the file once to check it.

Rules (file types, 25 MB limit, the download limit, course codes) are in `src/domain/library.ts`.

Who can do what:

| | Visitor | Member, not verified | Verified member | Reviewer |
| --- | --- | --- | --- | --- |
| Browse approved titles | yes | yes | yes | yes |
| Download | no | 10 different files | unlimited | unlimited |
| Share a file | no | no | yes | if verified |
| Review, take down | no | no | no | yes |

Reviewers are super admins, the Director of Studies and members given `library_reviewer` (a super
admin grants it at `/organizer/library/access`). Verified means an admin has confirmed the member's
matric number.

## Public routes

### `GET /api/library/materials`

Approved materials, 24 a page. Query: `course` (any spelling of a code, e.g. `csc301`), `type`
(`notes`, `slides`, `past_question`, `assignment`), `level` (`100` to `600`), `q` (searches title,
course code and course title), `sort` (`recent` or `downloads`), `page`.

```json
{
  "materials": [
    {
      "id": "<uuid>", "title": "2023 exam paper", "courseCode": "MTH 202", "courseTitle": "Linear Algebra",
      "level": "200", "type": "past_question", "session": "2023/2024", "semester": "first",
      "description": null, "uploaderName": "Zainab B.", "downloads": 14, "sizeBytes": 812000,
      "fileType": "pdf", "approvedAt": "2026-12-25T10:00:00.000Z"
    }
  ],
  "page": 1, "pageSize": 24, "hasMore": false
}
```

Never included: the storage key, the original file name (it can carry a person's name), the hash,
or who uploaded it beyond first name and initial.

### `GET /api/library/courses`

Courses with approved materials, for the filter: `{ "courses": [{ "code", "title", "materials" }] }`.

## Member routes (signed in)

| Route | Answer |
| --- | --- |
| `GET /api/library/allowance` | `{ verified, limit, used, remaining }`; `limit`, `used` and `remaining` are `null` for verified members. |
| `POST /api/library/materials/:id/download` | `{ url, allowance }`: a link valid for 5 minutes. Counts once per member and file, so a re-download is free. `403 download_limit_reached` past the limit, `404` for a file that isn't approved (your own uploads excepted), `429` past 120 an hour. |
| `POST /api/library/materials` (verified) | Body: `title`, `courseCode`, `courseTitle`, `type`, optional `session` (`2024/2025`), `semester` (`first`/`second`), `description`, and `file: { name, size }`. Answers `{ id, upload: { method, url, headers }, expiresInSec }`. PUT the file to `upload.url` with exactly those headers within 15 minutes. 20 uploads a day. |
| `POST /api/library/materials/:id/complete` | After the upload. Reads the file: `409 upload_missing` if it isn't there, `413 file_too_large` (and it is deleted), `415 file_type_mismatch` if its content isn't what its extension says (it is deleted). Otherwise `{ status: "pending", duplicateOf }`, where `duplicateOf` (`{ id, title, status }` or `null`) is the same file already shared for the course. Safe to repeat. |
| `GET /api/library/me/materials` | Your uploads, every status, with `rejectionReason`. |
| `DELETE /api/library/me/materials/:id` | Deletes your upload and its file. `204`. |

## Reviewer routes

| Route | Answer |
| --- | --- |
| `GET /api/admin/library/materials?status=pending&page=1` | The queue (oldest first), or `approved` / `rejected` (newest first). Each with the uploader's full name and matric number, the file type and `duplicateOf` (the title of the same file already shared for the course). Also `counts` per status. |
| `GET /api/admin/library/materials/:id/file` | `{ url }`: a 5-minute link to read the file before deciding. |
| `POST /api/admin/library/materials/:id/review` | `{ "decision": "approve" }` or `{ "decision": "reject", "reason": "..." }` (reason required, shown to the uploader). Only from `pending`; `409 not_pending` otherwise. Audited. |
| `DELETE /api/admin/library/materials/:id` | Takes a material down for good, file included. Audited. |

## Database

Migration `0018` adds `library_materials`, `library_downloads`, the `library_reviewer` role and
`DELETE` on `library_materials` for `mssn_app`. Run it by hand before the backend serves these
routes (Render does not run migrations).
