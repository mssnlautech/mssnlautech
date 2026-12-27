// The member verification screen (/organizer/members): GET /api/admin/members,
// GET /api/admin/members/:matric and PUT /api/admin/members/:matric/verification in
// backend/src/routes/admin.ts, documented in backend/docs/auth-api.md.

export type VerificationStatus = "unverified" | "verified";
export type MemberFilter = VerificationStatus | "all";

/** A member as an admin sees them. */
export type AdminMember = {
  matricNumber: string;
  fullName: string;
  email: string;
  faculty: string;
  department: string;
  level: string;
  gender: "male" | "female";
  verificationStatus: VerificationStatus;
  /** When the account was created (ISO). */
  registeredAt: string;
  roles: string[];
};

/** One page of members, and how many match the filter in all. */
export type MemberList = { members: AdminMember[]; count: number };

/** Rows per request (the backend allows up to 100). */
export const MEMBER_PAGE_SIZE = 50;

/**
 * The list request. The backend reads a search of digits as the start of a matric number, and
 * anything else as part of a name or email. Waiting members come oldest first, others newest first.
 */
export function memberListPath(status: MemberFilter, search: string, offset = 0): `/api/${string}` {
  const params = new URLSearchParams({ status, limit: String(MEMBER_PAGE_SIZE) });
  const q = search.trim();
  if (q) params.set("q", q);
  if (offset > 0) params.set("offset", String(offset));
  return `/api/admin/members?${params.toString()}`;
}
