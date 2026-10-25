import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { Logger } from "pino";
import type { Database } from "../db";
import { account, session, user, verification } from "../db/schema";
import type { Env } from "../env";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "../domain/passwords";
import { passwordResetEmail, verificationEmail } from "./emails";
import { verificationUrl, passwordResetUrl } from "./links";
import type { Background, Mailer } from "./mailer";

export const AUTH_BASE_PATH = "/api/auth";

export const SESSION_EXPIRES_IN_SEC = 60 * 60 * 24 * 7; // 7 days
export const SESSION_REFRESH_AFTER_SEC = 60 * 60 * 24; // slide the expiry forward at most once a day
export const VERIFICATION_EXPIRES_IN_SEC = 60 * 60 * 24; // 24 hours
export const RESET_EXPIRES_IN_SEC = 60 * 60; // 1 hour

/** Session cookie name. The __Host- prefix makes browsers insist on Secure, Path=/ and no Domain. */
export const sessionCookieName = (isProduction: boolean) => (isProduction ? "__Host-mssn_session" : "mssn_session");

export function createAuth(deps: { env: Env; db: Database; mailer: Mailer; background: Background; log: Logger }) {
  const { env, db, mailer, background, log } = deps;
  const isProduction = env.NODE_ENV === "production";

  return betterAuth({
    appName: "MSSN LAUTECH",
    baseURL: env.APP_URL,
    basePath: AUTH_BASE_PATH,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: env.TRUSTED_ORIGINS,
    telemetry: { enabled: false },

    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user, session, account, verification },
      transaction: true,
    }),

    emailAndPassword: {
      enabled: true,
      // Sign-up goes through our own endpoint (POST /api/auth/register) so the member profile is
      // created in the same transaction. Better Auth's own sign-up stays off.
      disableSignUp: true,
      requireEmailVerification: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      resetPasswordTokenExpiresIn: RESET_EXPIRES_IN_SEC,
      revokeSessionsOnPasswordReset: true,
      // Default scrypt hashing is kept: memory-hard, async (off the event loop), and well reviewed.
      sendResetPassword: async ({ user: u, token }) => {
        // Not awaited: a slow mail API must not make "this email exists" measurable by timing.
        background.run("mail.reset", () =>
          mailer.send(passwordResetEmail({ to: u.email, name: u.name, url: passwordResetUrl(env.APP_URL, token) })),
        );
      },
    },

    emailVerification: {
      expiresIn: VERIFICATION_EXPIRES_IN_SEC,
      sendOnSignUp: false,
      sendOnSignIn: false,
      autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user: u, token }) => {
        background.run("mail.verify", () =>
          mailer.send(verificationEmail({ to: u.email, name: u.name, url: verificationUrl(env.APP_URL, token) })),
        );
      },
    },

    // Single-use reset tokens are stored hashed, so a read-only leak of the table is not a takeover.
    verification: { storeIdentifier: "hashed" },

    session: {
      expiresIn: SESSION_EXPIRES_IN_SEC,
      updateAge: SESSION_REFRESH_AFTER_SEC,
    },

    advanced: {
      // Secure and the __Host- prefix are set explicitly below instead of Better Auth's own
      // __Secure- prefix, because __Host- is stricter (no Domain attribute is possible).
      useSecureCookies: false,
      cookies: { session_token: { name: sessionCookieName(isProduction) } },
      defaultCookieAttributes: { httpOnly: true, secure: isProduction, sameSite: "lax", path: "/" },
      // Raw IPs are never stored (the session table's ip_address stays empty). Rate limiting and
      // audit use our own HMAC-keyed implementation instead of Better Auth's IP-based one.
      ipAddress: { disableIpTracking: true },
    },
    rateLimit: { enabled: false },

    // Only Better Auth's own messages, through our redacting logger and without arguments.
    logger: {
      level: "error",
      log: (level, message) => {
        if (level === "error") log.error({ source: "better-auth", message }, "auth library error");
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
