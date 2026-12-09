import { and, desc, eq, gt } from "drizzle-orm";
import { timingSafeEqual } from "node:crypto";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { z } from "zod";
import { AuditAction, writeAudit, type AuditEvent } from "../auth/audit";
import { AUTH_BASE_PATH, sessionCookieName } from "../auth/auth";
import type { Auth } from "../auth/auth";
import { verifiedLandingPath } from "../auth/links";
import type { Background, Mailer } from "../auth/mailer";
import { consume, limiterKey, policies, resetBucket, type Bucket } from "../auth/rate-limit";
import { afterRegistration, firstAdminSetupAvailable, registerFirstAdmin, registerMember } from "../auth/register";
import { TURNSTILE_HEADER, type TurnstileVerifier } from "../auth/turnstile";
import type { Database } from "../db";
import { members, session, user } from "../db/schema";
import { lookupEmailSchema } from "../domain/email";
import { existingPasswordSchema, newPasswordSchema } from "../domain/passwords";
import { registerSchema } from "../domain/registration";
import type { Env } from "../env";
import { AppError, parseInput } from "../lib/errors";

export type AuthRouteDeps = {
  env: Env;
  db: Database;
  auth: Auth;
  mailer: Mailer;
  background: Background;
  verifyTurnstile: TurnstileVerifier;
  /**
   * Minimum time (ms) the enumeration-sensitive endpoints take to answer, so "exists" and
   * "does not exist" cannot be told apart by timing. Tests pass 0.
   */
  responseFloorMs: number;
};

const OK = { status: "ok" } as const;
const VERIFY_ERROR_CODES = new Set(["INVALID_TOKEN", "TOKEN_EXPIRED", "USER_NOT_FOUND"]);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const padTo = async (startedAt: number, floorMs: number) => {
  const left = floorMs - (Date.now() - startedAt);
  if (left > 0) await sleep(left);
};

const emailBody = z.object({ email: lookupEmailSchema });
const signInBody = z.object({ email: lookupEmailSchema, password: existingPasswordSchema });
const resetBody = z.object({ token: z.string().min(1).max(512), newPassword: newPasswordSchema });
const firstAdminBody = registerSchema.extend({ setupToken: z.string().min(1).max(512) });
const changePasswordBody = z
  .object({ currentPassword: existingPasswordSchema, newPassword: newPasswordSchema })
  .refine((d) => d.currentPassword !== d.newPassword, { path: ["newPassword"], message: "Choose a different password." });
const sessionIdParam = z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/) });

/** Maps what Better Auth answered to our error format. Messages are ours, never the library's. */
async function toAppError(res: Response): Promise<AppError> {
  const body = (await res.json().catch(() => null)) as { code?: unknown } | null;
  const code = typeof body?.code === "string" ? body.code : "";
  if (code === "INVALID_EMAIL_OR_PASSWORD") return new AppError(401, "invalid_credentials", "Invalid email or password.");
  if (code === "EMAIL_NOT_VERIFIED") {
    return new AppError(403, "email_not_verified", "Confirm your email to sign in. Check your inbox, or request a new link.");
  }
  if (code === "INVALID_TOKEN" || code === "TOKEN_EXPIRED") return new AppError(400, "invalid_token", "This link is invalid or has expired.");
  if (code === "INVALID_PASSWORD") return new AppError(400, "invalid_password", "Your current password is incorrect.");
  if (res.status >= 500) return new AppError(500, "internal_error", "Something went wrong. Please try again.");
  return new AppError(res.status === 429 ? 429 : 400, "request_failed", "The request could not be completed.");
}

export function createAuthBridge(deps: AuthRouteDeps) {
  const { env, db, auth, background } = deps;

  const key = (bucket: string, subject: string) => limiterKey(env.AUDIT_HMAC_SECRET, bucket, subject);

  async function enforce(buckets: Bucket[]) {
    const decision = await consume(db, buckets);
    if (!decision.allowed) {
      throw new AppError(429, "rate_limited", "Too many attempts. Please wait a little before trying again.", decision.retryAfterSec);
    }
  }

  /** Hands a request to Better Auth. Only fields we chose are passed on; nothing from the client body goes through unchecked. */
  async function forward(
    request: FastifyRequest,
    path: string,
    init: { method: "GET" | "POST"; body?: unknown; query?: Record<string, string>; withCookies?: boolean },
  ) {
    const url = new URL(`${AUTH_BASE_PATH}${path}`, env.APP_URL);
    for (const [k, v] of Object.entries(init.query ?? {})) url.searchParams.set(k, v);
    const headers = new Headers();
    for (const name of ["user-agent", "origin", "accept-language"]) {
      const v = request.headers[name];
      if (typeof v === "string") headers.set(name, v);
    }
    if (init.withCookies !== false && typeof request.headers.cookie === "string") headers.set("cookie", request.headers.cookie);
    if (init.body !== undefined) headers.set("content-type", "application/json");
    return auth.handler(
      new Request(url, {
        method: init.method,
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        redirect: "manual",
      }),
    );
  }

  const audit = (request: FastifyRequest, event: AuditEvent) =>
    background.run("audit", () => writeAudit(db, env.AUDIT_HMAC_SECRET, request.clientIp, event));

  const memberIdForUser = async (userId: string) => {
    const [row] = await db.select({ id: members.id }).from(members).where(eq(members.userId, userId));
    return row?.id ?? null;
  };
  const memberIdForEmail = async (email: string) => {
    const [row] = await db.select({ id: members.id }).from(members).innerJoin(user, eq(members.userId, user.id)).where(eq(user.email, email));
    return row?.id ?? null;
  };

  return { key, enforce, forward, audit, memberIdForUser, memberIdForEmail };
}

/** Routes anyone can reach. Each one is an explicit allowlist entry: Better Auth's other endpoints are never exposed. */
export function publicAuthRoutes(deps: AuthRouteDeps): FastifyPluginAsync {
  const { env, db, auth, mailer, background, verifyTurnstile, responseFloorMs } = deps;
  const bridge = createAuthBridge(deps);
  const { key, enforce, forward } = bridge;
  const captcha = (request: FastifyRequest) => verifyTurnstile(request.headers[TURNSTILE_HEADER] as string | undefined, request.clientIp);

  return async (app) => {
    app.get("/api/auth/first-admin-setup", async (_request, reply) => {
      reply.header("cache-control", "no-store");
      return { available: Boolean(env.INITIAL_ADMIN_SETUP_TOKEN) && (await firstAdminSetupAvailable(db)) };
    });

    app.post("/api/auth/first-admin-setup", async (request, reply) => {
      const startedAt = Date.now();
      await enforce([{ key: key("first-admin:ip", request.clientIp), policy: policies.firstAdminSetupIp }]);
      await captcha(request);
      const input = parseInput(firstAdminBody, request.body);
      const configuredToken = env.INITIAL_ADMIN_SETUP_TOKEN;
      const suppliedToken = Buffer.from(input.setupToken, "utf8");
      const expectedToken = Buffer.from(configuredToken ?? "", "utf8");
      const tokenMatches = configuredToken !== undefined && suppliedToken.length === expectedToken.length && timingSafeEqual(suppliedToken, expectedToken);
      if (!tokenMatches) throw new AppError(403, "invalid_setup_code", "The setup code is incorrect or setup is closed.");

      const { setupToken: _setupToken, ...registration } = input;
      const result = await registerFirstAdmin(
        { db, auth, auditSecret: env.AUDIT_HMAC_SECRET, clientIp: request.clientIp },
        registration,
      );
      if (result.outcome === "bootstrap_closed") {
        throw new AppError(410, "setup_closed", "First administrator setup has already been completed.");
      }

      afterRegistration(
        { db, auth, mailer, background, appUrl: env.APP_URL, contactEmail: env.MAIL_REPLY_TO_ADDRESS ?? env.MAIL_FROM_ADDRESS },
        registration,
        result.outcome,
      );
      await padTo(startedAt, responseFloorMs);
      return reply.send({ ...OK, message: "If this email can be registered, we have sent a confirmation link to it." });
    });

    // ── Sign up ────────────────────────────────────────────────────────────────────────────
    // Answers the same for a new address, an address that already has an account, and a matric
    // number that is taken. The difference shows up only in the email the address owner gets.
    app.post("/api/auth/register", async (request, reply) => {
      const startedAt = Date.now();
      await enforce([{ key: key("register:ip", request.clientIp), policy: policies.registerIp }]);
      await captcha(request);
      const input = parseInput(registerSchema, request.body);
      await enforce([{ key: key("register:email", input.email), policy: policies.registerEmail }]);

      const { outcome } = await registerMember({ db, auth }, input);
      afterRegistration({ db, auth, mailer, background, appUrl: env.APP_URL, contactEmail: env.MAIL_REPLY_TO_ADDRESS ?? env.MAIL_FROM_ADDRESS }, input, outcome);

      await padTo(startedAt, responseFloorMs);
      return reply.send({ ...OK, message: "If this email can be registered, we have sent a confirmation link to it." });
    });

    // ── Sign in ────────────────────────────────────────────────────────────────────────────
    app.post("/api/auth/sign-in/email", async (request, reply) => {
      const { email, password } = parseInput(signInBody, request.body);
      const emailIpKey = key("signin:email-ip", `${email}|${request.clientIp}`);
      await enforce([
        { key: key("signin:ip", request.clientIp), policy: policies.signInIp },
        { key: emailIpKey, policy: policies.signInEmailIp },
        { key: key("signin:email", email), policy: policies.signInEmail },
      ]);

      // rememberMe and callbackURL are not passed on: sessions are always the standard 7 days.
      const res = await forward(request, "/sign-in/email", { method: "POST", body: { email, password } });

      if (res.status === 200) {
        const data = (await res.json()) as { user?: { id?: string } };
        const userId = data.user?.id;
        background.run("signin.success", async () => {
          await resetBucket(db, emailIpKey);
          const actor = userId ? await bridge.memberIdForUser(userId) : null;
          await writeAudit(db, env.AUDIT_HMAC_SECRET, request.clientIp, { actorMemberId: actor, action: AuditAction.signInSuccess });
        });
        const cookies = res.headers.getSetCookie();
        if (cookies.length > 0) void reply.header("set-cookie", cookies);
        // Better Auth's body carries the session token and the user record; neither is passed on.
        return reply.send(OK);
      }

      background.run("signin.failure", async () => {
        const actor = await bridge.memberIdForEmail(email);
        await writeAudit(db, env.AUDIT_HMAC_SECRET, request.clientIp, {
          actorMemberId: actor,
          action: AuditAction.signInFailure,
          detail: { status: res.status },
        });
      });
      throw await toAppError(res);
    });

    app.post("/api/auth/sign-out", async (request, reply) => {
      const res = await forward(request, "/sign-out", { method: "POST", body: {} });
      const cookies = res.headers.getSetCookie();
      if (cookies.length > 0) void reply.header("set-cookie", cookies);
      return reply.send(OK);
    });

    // ── Email verification ─────────────────────────────────────────────────────────────────
    app.get("/api/auth/verify-email", async (request, reply) => {
      const { token } = parseInput(z.object({ token: z.string().min(1).max(2048) }), request.query);
      await enforce([{ key: key("verify:ip", request.clientIp), policy: policies.tokenIp }]);
      // No callbackURL is passed to Better Auth: this route decides where the browser goes, so a
      // failure can never carry the success flag, and a link cannot choose its own destination.
      const res = await forward(request, "/verify-email", { method: "GET", query: { token }, withCookies: false });
      if (res.status === 200) return reply.redirect(`${env.APP_URL}${verifiedLandingPath}`, 302);
      const body = (await res.json().catch(() => null)) as { code?: unknown } | null;
      const code = typeof body?.code === "string" && VERIFY_ERROR_CODES.has(body.code) ? body.code : "INVALID_TOKEN";
      return reply.redirect(`${env.APP_URL}/login?error=${code}`, 302);
    });

    app.post("/api/auth/send-verification-email", async (request, reply) => {
      const startedAt = Date.now();
      const { email } = parseInput(emailBody, request.body);
      await enforce([
        { key: key("resend:ip", request.clientIp), policy: policies.resendIp },
        { key: key("resend:email", email), policy: policies.resendEmail },
      ]);
      // No cookies forwarded: this must take the anonymous path, the same for every address.
      await forward(request, "/send-verification-email", {
        method: "POST",
        body: { email },
        withCookies: false,
      });
      await padTo(startedAt, responseFloorMs);
      return reply.send({ ...OK, message: "If that address has an unconfirmed account, we have sent a new link." });
    });

    // ── Password reset ─────────────────────────────────────────────────────────────────────
    app.post("/api/auth/request-password-reset", async (request, reply) => {
      const startedAt = Date.now();
      const { email } = parseInput(emailBody, request.body);
      await enforce([
        { key: key("reset:ip", request.clientIp), policy: policies.resetRequestIp },
        { key: key("reset:email", email), policy: policies.resetRequestEmail },
      ]);
      await captcha(request);
      // redirectTo is not passed on; the email link is built by us.
      await forward(request, "/request-password-reset", { method: "POST", body: { email }, withCookies: false });
      await padTo(startedAt, responseFloorMs);
      return reply.send({ ...OK, message: "If that email has an account, we have sent a reset link." });
    });

    app.post("/api/auth/reset-password", async (request, reply) => {
      const { token, newPassword } = parseInput(resetBody, request.body);
      await enforce([{ key: key("resettoken:ip", request.clientIp), policy: policies.tokenIp }]);

      // Look the token up first so the audit entry can name the account (the token is consumed by the reset).
      const ctx = await auth.$context;
      const pending = await ctx.internalAdapter.findVerificationValue(`reset-password:${token}`);
      const userId = pending?.value ?? null;

      const res = await forward(request, "/reset-password", { method: "POST", body: { token, newPassword }, withCookies: false });
      if (res.status !== 200) throw await toAppError(res);

      background.run("reset.audit", async () => {
        const actor = userId ? await bridge.memberIdForUser(userId) : null;
        await writeAudit(db, env.AUDIT_HMAC_SECRET, request.clientIp, { actorMemberId: actor, action: AuditAction.passwordReset });
      });
      return reply.send(OK);
    });
  };
}

/** Routes for a signed-in member about their own account and sessions. Registered behind requireAuth. */
export function accountRoutes(deps: AuthRouteDeps): FastifyPluginAsync {
  const { env, db } = deps;
  const bridge = createAuthBridge(deps);
  const { key, enforce, forward, audit } = bridge;

  return async (app) => {
    app.post("/api/auth/change-password", async (request, reply) => {
      const me = request.auth!;
      const { currentPassword, newPassword } = parseInput(changePasswordBody, request.body);
      await enforce([{ key: key("changepw:user", me.userId), policy: policies.changePasswordUser }]);

      // revokeOtherSessions is forced on: a password change always signs out every other device.
      const res = await forward(request, "/change-password", {
        method: "POST",
        body: { currentPassword, newPassword, revokeOtherSessions: true },
      });
      if (res.status !== 200) throw await toAppError(res);

      audit(request, { actorMemberId: me.memberId, action: AuditAction.passwordChanged });
      const cookies = res.headers.getSetCookie();
      if (cookies.length > 0) void reply.header("set-cookie", cookies);
      return reply.send(OK);
    });

    // Sessions are identified by id; the session token never leaves the server.
    app.get("/api/auth/sessions", async (request) => {
      const me = request.auth!;
      const rows = await db
        .select({ id: session.id, createdAt: session.createdAt, expiresAt: session.expiresAt, userAgent: session.userAgent })
        .from(session)
        .where(and(eq(session.userId, me.userId), gt(session.expiresAt, new Date())))
        .orderBy(desc(session.createdAt));
      return {
        sessions: rows.map((s) => ({
          id: s.id,
          createdAt: s.createdAt,
          expiresAt: s.expiresAt,
          userAgent: s.userAgent ? s.userAgent.slice(0, 200) : null,
          current: s.id === me.sessionId,
        })),
      };
    });

    const clearSessionCookie = (reply: import("fastify").FastifyReply) =>
      reply.clearCookie(sessionCookieName(env.NODE_ENV === "production"), {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure: env.NODE_ENV === "production",
      });

    app.delete("/api/auth/sessions/:id", async (request, reply) => {
      const me = request.auth!;
      const { id } = parseInput(sessionIdParam, request.params);
      // Scoped to the caller's own sessions: another member's id behaves exactly like a missing one.
      const removed = await db.delete(session).where(and(eq(session.id, id), eq(session.userId, me.userId))).returning({ id: session.id });
      if (removed.length === 0) throw new AppError(404, "not_found", "Not found.");
      const wasCurrent = id === me.sessionId;
      audit(request, { actorMemberId: me.memberId, action: AuditAction.sessionRevoked, detail: { current: wasCurrent } });
      if (wasCurrent) clearSessionCookie(reply);
      return reply.send(OK);
    });

    app.post("/api/auth/sign-out-all", async (request, reply) => {
      const me = request.auth!;
      const removed = await db.delete(session).where(eq(session.userId, me.userId)).returning({ id: session.id });
      audit(request, { actorMemberId: me.memberId, action: AuditAction.sessionsRevokedAll, detail: { count: removed.length } });
      clearSessionCookie(reply);
      return reply.send({ ...OK, revoked: removed.length });
    });

  };
}
