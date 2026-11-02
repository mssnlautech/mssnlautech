import { eq } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import { members } from "../db/schema";
import { AppError } from "../lib/errors";

/** Everything a protected route may need to know about the caller. Set by requireAuth. */
export type AuthContext = {
  userId: string;
  /** The account's (lower-case, confirmed) email address. */
  email: string;
  sessionId: string;
  memberId: string;
  roles: string[];
  verificationStatus: "unverified" | "verified";
  profile: {
    fullName: string;
    matricNumber: string;
    faculty: string;
    department: string;
    level: string;
    gender: string;
    residentialArea: string;
  };
};

declare module "fastify" {
  interface FastifyRequest {
    auth: AuthContext | null;
  }
}

const toHeaders = (raw: FastifyRequest["headers"]) => {
  const h = new Headers();
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string") h.set(k, v);
    else if (Array.isArray(v)) h.set(k, v.join(", "));
  }
  return h;
};

/**
 * Resolves the session cookie to a verified, existing member or refuses the request.
 * Also forwards the refreshed session cookie (sliding expiry) to the browser.
 */
export async function requireAuth(request: FastifyRequest, reply: FastifyReply) {
  const { auth, db } = request.server;

  const result = await auth.api.getSession({ headers: toHeaders(request.headers), returnHeaders: true });
  const current = result.response;
  if (!current) throw new AppError(401, "unauthorized", "Sign in to continue.");

  const setCookies = result.headers.getSetCookie();
  if (setCookies.length > 0) void reply.header("set-cookie", setCookies);

  // Defence in depth: sign-in already refuses unverified emails, so this should never trip.
  if (!current.user.emailVerified) throw new AppError(403, "email_not_verified", "Verify your email to continue.");

  // One query: the profile and its roles.
  const member = await db.query.members.findFirst({
    where: eq(members.userId, current.user.id),
    with: { roles: { with: { role: true } } },
  });
  if (!member) throw new AppError(403, "no_profile", "Your account has no member profile.");

  request.auth = {
    userId: current.user.id,
    email: current.user.email,
    sessionId: current.session.id,
    memberId: member.id,
    roles: member.roles.map((r) => r.role.key),
    verificationStatus: member.verificationStatus,
    profile: {
      fullName: member.fullName,
      matricNumber: member.matricNumber,
      faculty: member.faculty,
      department: member.department,
      level: member.level,
      gender: member.gender,
      residentialArea: member.residentialArea,
    },
  };
}

/** Allows the request only if the caller holds at least one of the roles. Implies requireAuth. */
export function requireRole(...allowed: string[]) {
  return async function requireRoleGuard(request: FastifyRequest, reply: FastifyReply) {
    if (!request.auth) await requireAuth(request, reply);
    const have = request.auth?.roles ?? [];
    if (!allowed.some((r) => have.includes(r))) {
      throw new AppError(403, "forbidden", "You do not have access to this.");
    }
  };
}

/** Members whose matric number an admin has confirmed. Gate for dues, CBT, hostel, certificates. */
export async function requireVerifiedMember(request: FastifyRequest, reply: FastifyReply) {
  if (!request.auth) await requireAuth(request, reply);
  if (request.auth?.verificationStatus !== "verified") {
    throw new AppError(403, "member_not_verified", "Your membership has not been verified yet.");
  }
}
