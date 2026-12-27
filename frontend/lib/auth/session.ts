import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { backendGet } from "@/lib/backend";
import { isOrganizerPath } from "@/lib/auth/organizer-tools";
import { isPortalPath, portalGate } from "@/lib/auth/portal-gate";
import { PATHNAME_HEADER } from "@/lib/backend-headers";
import { features } from "@/lib/features";

export {
  CBT_ORGANIZER_ACCESS_PATH,
  CBT_ORGANIZER_PATH,
  DAWRAH_ORGANIZER_ACCESS_PATH,
  DAWRAH_ORGANIZER_EXAM_PATH,
  DAWRAH_ORGANIZER_PATH,
  DUES_ORGANIZER_ACCESS_PATH,
  DUES_ORGANIZER_PATH,
  EVENTS_ORGANIZER_ACCESS_PATH,
  EVENTS_ORGANIZER_CHECK_IN_PATH,
  EVENTS_ORGANIZER_PATH,
  EVENTS_ORGANIZER_TICKETS_PATH,
  GOLDEN_INK_ORGANIZER_ACCESS_PATH,
  GOLDEN_INK_ORGANIZER_PATH,
  LIBRARY_ORGANIZER_ACCESS_PATH,
  LIBRARY_ORGANIZER_PATH,
  MEMBERS_ORGANIZER_PATH,
  ORGANIZER_HOME_PATH,
  PORTAL_ORGANIZER_ACCESS_PATH,
} from "@/lib/auth/organizer-tools";

// Who is signed in, for server components: the backend's GET /api/me (see lib/backend.ts).

export type Member = {
  fullName: string;
  firstName: string;
  email: string;
  matricNumber: string;
  faculty: string;
  department: string;
  level: string;
  gender: "male" | "female";
  residentialArea: string;
  roles: string[];
  /** "verified" only once an admin has confirmed the matric number. */
  verificationStatus: "verified" | "unverified";
};

export type CurrentMember =
  | { status: "signed-in"; member: Member }
  | { status: "signed-out" }
  /** The backend could not be asked (not configured, down, timed out). Not the same as signed out. */
  | { status: "unavailable" };

type MeResponse = {
  profile?: Partial<Record<keyof Omit<Member, "firstName" | "email" | "roles" | "verificationStatus">, unknown>>;
  email?: unknown;
  roles?: unknown;
  verificationStatus?: unknown;
};

function toMember(body: MeResponse): Member | null {
  const p = body.profile;
  const text = (v: unknown) => (typeof v === "string" ? v : null);
  const fullName = text(p?.fullName);
  if (!p || !fullName || (p.gender !== "male" && p.gender !== "female")) return null;
  return {
    fullName,
    firstName: fullName.split(/\s+/)[0] ?? fullName,
    email: text(body.email) ?? "",
    matricNumber: text(p.matricNumber) ?? "",
    faculty: text(p.faculty) ?? "",
    department: text(p.department) ?? "",
    level: text(p.level) ?? "",
    gender: p.gender,
    residentialArea: text(p.residentialArea) ?? "",
    roles: Array.isArray(body.roles) ? body.roles.filter((r): r is string => typeof r === "string") : [],
    verificationStatus: body.verificationStatus === "verified" ? "verified" : "unverified",
  };
}

/**
 * The signed-in member, or why there is none. Never throws, and a 401 is simply "signed-out".
 * Cached per request, so a layout and its page share one backend call.
 *
 * A server component cannot set cookies, so a refreshed session cookie the backend may send
 * back here is dropped; components/portal/session-refresh.tsx makes one browser call per portal
 * visit so the sliding session still gets extended.
 */
export const getCurrentMember = cache(async (): Promise<CurrentMember> => {
  const res = await backendGet<MeResponse>("/api/me");
  if (res.status === 401) return { status: "signed-out" };
  if (!res.ok) return { status: "unavailable" };
  const member = toMember(res.data);
  return member ? { status: "signed-in", member } : { status: "unavailable" };
});

/** Only known internal destinations, so ?next= can never send someone off the site. */
export function safeNextPath(value: string | string[] | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  return isOrganizerPath(value) || isPortalPath(value) ? value : undefined;
}

/** Sends a signed-out visitor to /login, back to `here` (or the page proxy.ts says was asked for) afterwards. */
export async function redirectToLogin(here?: string): Promise<never> {
  const next = safeNextPath(here ?? (await headers()).get(PATHNAME_HEADER) ?? undefined);
  redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
}

/**
 * For member-only pages: the member, or a redirect to /login. The decision is the backend's
 * answer to this request, never anything the browser says.
 */
export async function requireMember(here?: string): Promise<Member> {
  const current = await getCurrentMember();
  if (current.status === "signed-in") return current.member;
  if (current.status === "signed-out") return redirectToLogin(here);
  // Shown by the nearest error boundary, with a retry button.
  throw new Error("The member service is unavailable right now.");
}

/**
 * For the portal's layout and pages (each page checks again, since layouts don't re-render on
 * navigation): the member, as requireMember. Before launch, a 404 for everyone outside the
 * preview group, signed out included (lib/auth/portal-gate.ts).
 */
export async function requirePortalMember(here?: string): Promise<Member> {
  if (portalGate(await getCurrentMember(), features.memberPortal) === "not-found") notFound();
  return requireMember(here);
}
