import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { PATHNAME_HEADER, PROXY_SECRET_HEADER, backendBaseUrl, clientAddress } from "@/lib/backend-headers";

// Who is signed in, for server components. Asks the backend's GET /api/me directly with
// BACKEND_URL, forwarding the visitor's session cookie and adding the proxy secret. Neither the
// secret nor the cookie value ever reaches the browser from here. Contract: backend/docs/auth-api.md.

/** Production cookie name first; `mssn_session` is the development name. */
const SESSION_COOKIES = ["__Host-mssn_session", "mssn_session"] as const;

export type Member = {
  fullName: string;
  firstName: string;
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
  profile?: Partial<Record<keyof Omit<Member, "firstName" | "roles" | "verificationStatus">, unknown>>;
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
  // Read the request first: it makes every page that asks render per request, never at build time.
  const jar = await cookies();
  const base = backendBaseUrl(process.env.BACKEND_URL);
  const secret = process.env.BACKEND_PROXY_SECRET || undefined;
  const development = process.env.NODE_ENV === "development";
  if (!base || (!secret && !development)) return { status: "unavailable" };

  const name = SESSION_COOKIES.find((n) => jar.has(n));
  // No session cookie: nobody is signed in, and there is no need to ask.
  if (!name) return { status: "signed-out" };

  const forward = new Headers({ accept: "application/json", cookie: `${name}=${jar.get(name)!.value}` });
  if (secret) forward.set(PROXY_SECRET_HEADER, secret);
  // The visitor's address (set by proxy.ts), so the backend's per-IP limits count them and not
  // this server. Unknown outside development: fail closed and don't ask the backend at all.
  const client = clientAddress(await headers(), { development });
  if (!client && !development) return { status: "unavailable" };
  if (client) forward.set("x-forwarded-for", client);

  try {
    const res = await fetch(new URL("/api/me", base), { headers: forward, cache: "no-store", signal: AbortSignal.timeout(8_000) });
    if (res.status === 401) return { status: "signed-out" };
    if (!res.ok) return { status: "unavailable" };
    const member = toMember((await res.json()) as MeResponse);
    return member ? { status: "signed-in", member } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
});

/** Only relative portal paths, so ?next= can never send someone off the site. */
export function safeNextPath(value: string | string[] | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  return /^\/portal(\/[A-Za-z0-9/_-]*)?$/.test(value) ? value : undefined;
}

/**
 * For member-only pages: the member, or a redirect to /login (back to `here`, or the page
 * proxy.ts says was asked for, afterwards). The decision is the backend's answer to this request,
 * never anything the browser says.
 */
export async function requireMember(here?: string): Promise<Member> {
  const current = await getCurrentMember();
  if (current.status === "signed-in") return current.member;
  if (current.status === "signed-out") {
    const next = safeNextPath(here ?? (await headers()).get(PATHNAME_HEADER) ?? undefined);
    redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  }
  // Shown by the nearest error boundary, with a retry button.
  throw new Error("The member service is unavailable right now.");
}
