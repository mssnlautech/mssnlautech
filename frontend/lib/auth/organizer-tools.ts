// The organizer pages under /organizer: they work while the member portal is off, for people
// given a role by a super admin. The role lists only decide which links to show; the backend
// checks every request itself (DAWRAH_ADMIN_ROLES in backend/src/routes/dawrah.ts,
// GOLDEN_INK_STAFF_ROLES in backend/src/routes/golden-ink.ts, LIBRARY_REVIEW_ROLES in
// backend/src/routes/library.ts, LEDGER_ROLES in backend/src/routes/payments.ts, CBT_STAFF_ROLES
// in backend/src/domain/cbt.ts, EVENT_ADMIN_ROLES and CHECKIN_ROLES in backend/src/routes/events.ts,
// and VERIFIER_ROLES and the super-admin-only role grants in backend/src/routes/admin.ts).
// Keep them in step.

import { canPreviewPortal } from "@/lib/auth/portal-gate";

export const ORGANIZER_HOME_PATH = "/organizer";
export const DAWRAH_ORGANIZER_PATH = "/organizer/dawrah";
export const DAWRAH_ORGANIZER_ACCESS_PATH = "/organizer/dawrah/access";
export const DAWRAH_ORGANIZER_EXAM_PATH = "/organizer/dawrah/exam";
export const GOLDEN_INK_ORGANIZER_PATH = "/organizer/golden-ink";
export const GOLDEN_INK_ORGANIZER_ACCESS_PATH = "/organizer/golden-ink/access";
export const LIBRARY_ORGANIZER_PATH = "/organizer/library";
export const LIBRARY_ORGANIZER_ACCESS_PATH = "/organizer/library/access";
export const DUES_ORGANIZER_PATH = "/organizer/dues";
export const DUES_ORGANIZER_ACCESS_PATH = "/organizer/dues/access";
export const MEMBERS_ORGANIZER_PATH = "/organizer/members";
export const PORTAL_ORGANIZER_ACCESS_PATH = "/organizer/portal/access";
export const CBT_ORGANIZER_PATH = "/organizer/cbt";
export const CBT_ORGANIZER_ACCESS_PATH = "/organizer/cbt/access";
export const EVENTS_ORGANIZER_PATH = "/organizer/events";
export const EVENTS_ORGANIZER_TICKETS_PATH = "/organizer/events/tickets";
export const EVENTS_ORGANIZER_CHECK_IN_PATH = "/organizer/events/check-in";
export const EVENTS_ORGANIZER_ACCESS_PATH = "/organizer/events/access";

const ORGANIZER_PATHS: readonly string[] = [
  ORGANIZER_HOME_PATH,
  DAWRAH_ORGANIZER_PATH,
  DAWRAH_ORGANIZER_ACCESS_PATH,
  DAWRAH_ORGANIZER_EXAM_PATH,
  GOLDEN_INK_ORGANIZER_PATH,
  GOLDEN_INK_ORGANIZER_ACCESS_PATH,
  LIBRARY_ORGANIZER_PATH,
  LIBRARY_ORGANIZER_ACCESS_PATH,
  DUES_ORGANIZER_PATH,
  DUES_ORGANIZER_ACCESS_PATH,
  MEMBERS_ORGANIZER_PATH,
  PORTAL_ORGANIZER_ACCESS_PATH,
  CBT_ORGANIZER_PATH,
  CBT_ORGANIZER_ACCESS_PATH,
  EVENTS_ORGANIZER_PATH,
  EVENTS_ORGANIZER_TICKETS_PATH,
  EVENTS_ORGANIZER_CHECK_IN_PATH,
  EVENTS_ORGANIZER_ACCESS_PATH,
];

/** Exactly one of the organizer pages (no prefixes, queries or anything else). */
export const isOrganizerPath = (value: string) => ORGANIZER_PATHS.includes(value);

const DAWRAH_ROLES = ["super_admin", "pro", "general_secretary", "director_of_studies", "madrasah_coordinator", "dawrah_organizer"];
const GOLDEN_INK_ROLES = ["super_admin", "pro", "general_secretary", "golden_ink_editor"];
const LIBRARY_ROLES = ["super_admin", "director_of_studies", "library_reviewer"];
const DUES_ROLES = ["financial_secretary", "super_admin"];
const CBT_ROLES = ["super_admin", "director_of_studies", "madrasah_coordinator", "cbt_editor"];
const EVENT_ROLES = ["super_admin", "pro"];
/** Door volunteers (ticket_checker) check tickets in without being able to edit events. */
const CHECK_IN_ROLES = [...EVENT_ROLES, "ticket_checker"];
const VERIFIER_ROLES = ["super_admin"];
const ROLE_GRANT_ROLES = ["super_admin"];

export type OrganizerTool = { href: string; title: string; description: string };

const TOOLS: (OrganizerTool & { roles: readonly string[] })[] = [
  {
    href: DAWRAH_ORGANIZER_PATH,
    title: "Dawrah attendance",
    description: "Daily check-in, attendance records, the exam and certificates.",
    roles: DAWRAH_ROLES,
  },
  {
    href: GOLDEN_INK_ORGANIZER_PATH,
    title: "Golden Ink submissions",
    description: "Every essay entry by category, a CSV export and each essay to download.",
    roles: GOLDEN_INK_ROLES,
  },
  {
    href: LIBRARY_ORGANIZER_PATH,
    title: "Materials library",
    description: "Review notes, slides and past questions members share, and take down any that shouldn't be there.",
    roles: LIBRARY_ROLES,
  },
  {
    href: DUES_ORGANIZER_PATH,
    title: "Dues and payments",
    description: "Who has paid each session's dues, every payment made online, and a CSV of either.",
    roles: DUES_ROLES,
  },
  {
    href: CBT_ORGANIZER_PATH,
    title: "CBT tests",
    description: "Set practice tests and mock exams for members, add the questions and see the scores.",
    roles: CBT_ROLES,
  },
  {
    href: EVENTS_ORGANIZER_PATH,
    title: "Events and tickets",
    description: "Set up event registration, open or close it, and see who has a ticket.",
    roles: EVENT_ROLES,
  },
  {
    href: EVENTS_ORGANIZER_CHECK_IN_PATH,
    title: "Ticket check-in",
    description: "Scan tickets at the door with a phone, or type the code.",
    roles: CHECK_IN_ROLES,
  },
  {
    href: MEMBERS_ORGANIZER_PATH,
    title: "Member verification",
    description: "Check new members against school records and confirm their membership.",
    roles: VERIFIER_ROLES,
  },
  {
    href: PORTAL_ORGANIZER_ACCESS_PATH,
    title: "Portal testers",
    description: "Choose who can try the member portal before it opens to everyone.",
    roles: ROLE_GRANT_ROLES,
  },
];

/** The /organizer home's link to the portal, for the preview group before launch. */
const PORTAL_PREVIEW: OrganizerTool = {
  href: "/portal",
  title: "Member portal (preview)",
  description: "The portal as members will see it. Until it opens, only testers and super admins can use it.",
};

/** The organizer pages a member with these roles can use, in menu order. */
export function organizerToolsFor(roles: readonly string[]): OrganizerTool[] {
  return TOOLS.filter((tool) => tool.roles.some((role) => roles.includes(role))).map(({ href, title, description }) => ({ href, title, description }));
}

/** What the /organizer home offers: before launch, the portal preview first, then the organizer pages. */
export function organizerHomeFor(roles: readonly string[], portalLive: boolean): OrganizerTool[] {
  return [...(!portalLive && canPreviewPortal(roles) ? [PORTAL_PREVIEW] : []), ...organizerToolsFor(roles)];
}
