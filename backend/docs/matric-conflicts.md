# Plan: resolving a matric number conflict

A matric number typed at sign-up proves nothing. Anyone can type someone else's, and the database lets exactly one account hold each number. This is the plan for what happens when two people claim the same number. No endpoint exists for it yet.

## What the system does today

- `members.matric_number` is unique. The second registration with a taken number is rolled back as a whole (no auth user is left behind) and the person gets the same response as any other registration, followed by a deliberately vague email: "We could not complete your registration". The first holder is never told, and the site never says which account holds the number.
- Every new member starts with `verification_status = 'unverified'`. Nothing sensitive (dues, CBT, hostel requests, certificates) is released until an admin sets `verified`. So squatting on a number gets the squatter an unverified profile and no data.
- Only a super admin can change `verification_status`, through `PUT /api/admin/members/:matric/verification`, and every change is written to `audit_log` with the previous and new status.

## Who is affected

| Case | Situation | Risk |
| --- | --- | --- |
| A | Genuine student registers, then an impostor tries the same number | Impostor is blocked automatically. Nothing to do. |
| B | Impostor registers first, genuine student is blocked | Genuine student cannot register. This is the case that needs a human. |
| C | Same student made two accounts (new email, forgot the old one) | Duplicate; should be merged or the old one closed. |
| D | Typo: the number belongs to a different, real student | Wrong profile data on a real number. |

## Process

1. **Intake.** The blocked student emails the address in the "could not complete" message (the MAIL_FROM contact) from their school address if they have one, with their full name, matric number, level and department. Optionally the future admin screen has a "report a conflict" form. The report itself is stored (a `matric_claims` table, see below) so it can be audited.
2. **Find the holder.** A super admin looks the matric number up (the future admin member lookup; the verification endpoint already takes the number). They see the holder's name, the registration time, and the status.
3. **Check who is genuine.** Evidence, strongest first:
   1. The holder is already `verified`: an admin checked them against a record. Treat as genuine unless the claimant can show something stronger (see ii and iii).
   2. The holder is `unverified`: nobody has vouched for them. Ask both parties for the same two things: a photo of the student ID card and the matching entry on the LAUTECH student portal or admission letter. A school-issued email address (`@lautech.edu.ng`) on one account and not the other is supporting evidence, not proof.
   3. If still unclear, the Welfare or Academics directorate confirms in person (level mates, department office).
4. **Decide, and act.**
   - *Claimant is genuine, holder is an impostor or duplicate:* a super admin closes the holder's account (deleting the auth user cascades to the profile and removes sessions; the payment ledger keeps its rows with the member detached) and tells the claimant to register again. The holder is not told which detail was wrong.
   - *Holder is genuine:* the claimant is told the number is already registered to a verified member and to contact the admins if they believe that is wrong.
   - *Same person (case C):* keep the account with history (dues, tickets); close the other.
   - *Typo (case D):* correct the number on the profile (admin action, audited), then let the claimant register.
5. **Record.** Every step is an `audit_log` entry (`member.deleted`, `member.matric_corrected`, ...) with the admin as actor and the claim id in `detail`. Never put names, emails or ID numbers in `detail`.

## What to build later (not needed to launch)

- **`matric_claims` table:** claimant name, claimant contact email (hashed or access-restricted), matric number, status (`open`, `genuine_claimant`, `genuine_holder`, `duplicate`, `closed`), resolved_by, resolved_at. Plus admin endpoints to list and resolve, all behind `super_admin`, all audited.
- **Admin member lookup by matric number** (read-only) so a super admin can see the holder's status without database access.
- **A "close account" admin action** that revokes sessions first and then deletes the auth user in one transaction, instead of doing it by hand in SQL.
- **School-email proof** as an optional faster path: a member who confirms a `@lautech.edu.ng` address can be auto-flagged for a quick admin check, but never auto-verified (school emails are given out to staff and alumni too).

## Rules that must not change

- Never reveal to the claimant who holds a number, or any detail of that account.
- Never auto-verify a member because of anything they typed.
- Never resolve a conflict without an audit entry naming the admin.
- Do not move a verified member's data to another account without a second admin's sign-off.
