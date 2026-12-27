// Who may open the member portal. Once it launches (features.memberPortal), every signed-in member.
// Before that, only the preview group: accounts a super admin gives `portal_tester` at
// /organizer/portal/access, and super admins themselves. Everyone else, signed out included, gets
// the same 404 as before, so the portal isn't revealed. The backend has no such flag: its portal
// routes check the session and verification on every request; this only decides whether the
// pages render.

/** The roles that open the portal before launch. */
export const PORTAL_PREVIEW_ROLES: readonly string[] = ["super_admin", "portal_tester"];

/** Whether someone holding these roles may use the portal before launch. */
export const canPreviewPortal = (roles: readonly string[]) => roles.some((role) => PORTAL_PREVIEW_ROLES.includes(role));

/** /portal and the pages under it, with nothing else (no queries, dots or backslashes). */
export const isPortalPath = (value: string) => /^\/portal(\/[A-Za-z0-9/_-]*)?$/.test(value);

/** Who is asking, as lib/auth/session.ts reports it. */
export type PortalVisitor =
  | { status: "signed-in"; member: { roles: readonly string[] } }
  | { status: "signed-out" }
  | { status: "unavailable" };

export type PortalGate = "open" | "sign-in" | "unavailable" | "not-found";

/** What a portal page does for this visitor while the portal is live or not. */
export function portalGate(visitor: PortalVisitor, live: boolean): PortalGate {
  if (!live) return visitor.status === "signed-in" && canPreviewPortal(visitor.member.roles) ? "open" : "not-found";
  if (visitor.status === "signed-in") return "open";
  return visitor.status === "signed-out" ? "sign-in" : "unavailable";
}
