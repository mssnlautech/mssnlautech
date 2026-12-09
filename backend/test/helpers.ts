import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Logger } from "pino";
import { vi } from "vitest";
import { buildApp } from "../src/app";
import type { Mail, Mailer } from "../src/auth/mailer";
import { PROXY_SECRET_HEADER } from "../src/auth/proxy";
import { createTurnstileVerifier } from "../src/auth/turnstile";
import type { Database } from "../src/db";
import * as schema from "../src/db/schema";
import { loadEnv, type Env } from "../src/env";
import { AppError } from "../src/lib/errors";
import { createLogger } from "../src/logger";
import type { ObjectStore } from "../src/storage/r2";

export const ORIGIN = "http://localhost:3000";
export const GOOD_CAPTCHA = "good-captcha-token";
export const STRONG_PASSWORD = "correct-horse-battery-9";

/** A fresh in-memory Postgres with every migration applied. Never connects anywhere. */
export async function createTestDb() {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: "src/db/migrations" });
  return { client, db: db as unknown as Database };
}

export function testEnv(overrides: Record<string, string> = {}): Env {
  return loadEnv({
    NODE_ENV: "test",
    // Never connected to: the database is injected. Only here to satisfy validation.
    DATABASE_URL: "postgresql://nobody:nothing@127.0.0.1:1/none",
    BETTER_AUTH_SECRET: "test-better-auth-secret-0123456789abcdef",
    AUDIT_HMAC_SECRET: "test-audit-hmac-secret-fedcba9876543210",
    APP_URL: ORIGIN,
    TRUSTED_ORIGINS: ORIGIN,
    TURNSTILE_SECRET_KEY: "test-turnstile-secret",
    BREVO_API_KEY: "test-brevo-key",
    MAIL_FROM_ADDRESS: "noreply@example.org",
    MAIL_FROM_NAME: "MSSN LAUTECH",
    BREVO_LIST_ID: "5",
    BREVO_DOI_TEMPLATE_ID: "1",
    NEWSLETTER_CONFIRM_REDIRECT_URL: `${ORIGIN}/newsletter/confirmed`,
    INITIAL_ADMIN_SETUP_TOKEN: "test-initial-admin-setup-token-0123456789",
    TRUST_PROXY: "1",
    LOG_LEVEL: "silent",
    ...overrides,
  });
}

export type TestApp = {
  app: Awaited<ReturnType<typeof buildApp>>;
  db: Database;
  sent: Mail[];
  env: Env;
  /** Wait for emails and audit rows queued off the request path. */
  settle: () => Promise<void>;
  close: () => Promise<void>;
};

/**
 * Builds the real app on a PGlite database. Email goes to the `sent` list. Turnstile accepts
 * only GOOD_CAPTCHA. Pass `db` to reuse a database (e.g. to prove limits survive a restart).
 * Brevo newsletter calls go to `brevoFetch`, which by default answers 201 without leaving the process,
 * and Paystack calls to `paystackFetch`.
 */
export async function makeApp(
  opts: { db?: Database; env?: Record<string, string>; floorMs?: number; log?: Logger; brevoFetch?: typeof fetch; paystackFetch?: typeof fetch; objectStore?: ObjectStore } = {},
): Promise<TestApp> {
  const created = opts.db ? null : await createTestDb();
  const db = opts.db ?? created!.db;
  const sent: Mail[] = [];
  const mailer: Mailer = {
    async send(mail) {
      sent.push(mail);
    },
  };
  const env = testEnv(opts.env);
  const app = await buildApp({
    env,
    log: opts.log ?? createLogger("silent"),
    db,
    close: async () => {
      await created?.client.close();
    },
    mailer,
    verifyTurnstile: async (token) => {
      if (token !== GOOD_CAPTCHA) throw new AppError(400, "captcha_failed", "Verification failed. Please try again.");
    },
    responseFloorMs: opts.floorMs ?? 0,
    brevoFetch: opts.brevoFetch ?? (async () => new Response("{}", { status: 201 })),
    // Paystack is never reached from tests: by default every call fails like an outage.
    paystackFetch: opts.paystackFetch ?? (async () => new Response("{}", { status: 500 })),
    objectStore: opts.objectStore,
  });
  await app.ready();
  return {
    app,
    db,
    sent,
    env,
    settle: () => app.background.idle(),
    close: () => app.close(),
  };
}

let counter = 0;
export const nextId = () => ++counter;

export function registerBody(overrides: Record<string, unknown> = {}) {
  const n = nextId();
  return {
    fullName: "Aisha Bello",
    email: `student${n}@example.com`,
    password: STRONG_PASSWORD,
    confirmPassword: STRONG_PASSWORD,
    faculty: "Engineering and Technology",
    department: "Computer Engineering",
    level: "300",
    gender: "female",
    residentialArea: "Under G",
    // Distinct, valid, 10 digits starting with a plausible entry year.
    matricNumber: `2022${String(100000 + n).padStart(6, "0")}`,
    ...overrides,
  };
}

type Call = {
  cookie?: string;
  origin?: string | null;
  captcha?: string | null;
  ip?: string;
  headers?: Record<string, string>;
  /** Sent automatically when the app has BACKEND_PROXY_SECRET, like the frontend's proxy does. null = leave it out. */
  proxySecret?: string | null;
};

/** The header the frontend's proxy adds, for apps built with BACKEND_PROXY_SECRET. */
export const proxyHeaders = (t: TestApp): Record<string, string> =>
  t.env.BACKEND_PROXY_SECRET ? { [PROXY_SECRET_HEADER]: t.env.BACKEND_PROXY_SECRET } : {};

export function call(t: TestApp, method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, body?: unknown, opts: Call = {}) {
  const headers: Record<string, string> = { "x-forwarded-for": opts.ip ?? `10.0.${nextId() % 250}.${nextId() % 250}`, ...opts.headers };
  const secret = opts.proxySecret === undefined ? t.env.BACKEND_PROXY_SECRET : opts.proxySecret;
  if (secret) headers[PROXY_SECRET_HEADER] = secret;
  if (opts.origin !== null) headers.origin = opts.origin ?? ORIGIN;
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.captcha !== null && opts.captcha !== undefined) headers["x-turnstile-token"] = opts.captcha;
  if (body !== undefined) headers["content-type"] = "application/json";
  return t.app.inject({ method, url, headers, payload: body === undefined ? undefined : JSON.stringify(body) });
}

export const register = (t: TestApp, body: Record<string, unknown>, opts: Call = {}) =>
  call(t, "POST", "/api/auth/register", body, { captcha: GOOD_CAPTCHA, ...opts });

/** Pulls the first link out of an email's plain text. */
export function linkIn(mail: Mail): URL {
  const m = /https?:\/\/\S+/.exec(mail.text);
  if (!m) throw new Error("no link in email");
  return new URL(m[0]);
}

export const lastMailTo = (t: TestApp, email: string) => [...t.sent].reverse().find((m) => m.to === email);

/** Register, then click the emailed link. Returns the credentials. */
export async function createVerifiedUser(t: TestApp, overrides: Record<string, unknown> = {}) {
  const body = registerBody(overrides);
  const res = await register(t, body);
  if (res.statusCode !== 200) throw new Error(`register failed: ${res.statusCode} ${res.body}`);
  await t.settle();
  const mail = lastMailTo(t, body.email as string);
  if (!mail) throw new Error("no verification email");
  const link = linkIn(mail);
  const verify = await t.app.inject({ method: "GET", url: link.pathname + link.search, headers: proxyHeaders(t) });
  if (verify.statusCode !== 302) throw new Error(`verify failed: ${verify.statusCode}`);
  return { email: body.email as string, password: body.password as string, body };
}

/** The session cookie ("name=value") from a response, or null. */
export function sessionCookie(res: { headers: Record<string, unknown> }, name = "mssn_session") {
  const raw = res.headers["set-cookie"];
  const list = Array.isArray(raw) ? raw : raw ? [String(raw)] : [];
  const line = list.find((c) => c.startsWith(`${name}=`));
  if (!line) return null;
  const pair = line.split(";")[0]!;
  return pair.endsWith("=") ? null : pair;
}

export async function signIn(t: TestApp, email: string, password: string, opts: Call = {}) {
  const res = await call(t, "POST", "/api/auth/sign-in/email", { email, password }, opts);
  return { res, cookie: sessionCookie(res) };
}

/** Verified user plus a live session cookie. */
export async function createSignedInUser(t: TestApp, overrides: Record<string, unknown> = {}) {
  const user = await createVerifiedUser(t, overrides);
  const { res, cookie } = await signIn(t, user.email, user.password);
  if (res.statusCode !== 200 || !cookie) throw new Error(`sign-in failed: ${res.statusCode} ${res.body}`);
  return { ...user, cookie };
}

/** Gives a member a role directly in the database (test setup only). */
export async function giveRole(db: Database, matric: string, roleKey: string) {
  const { eq } = await import("drizzle-orm");
  const [m] = await db.select({ id: schema.members.id }).from(schema.members).where(eq(schema.members.matricNumber, matric));
  const [r] = await db.select({ id: schema.roles.id }).from(schema.roles).where(eq(schema.roles.key, roleKey));
  await db.insert(schema.memberRoles).values({ memberId: m!.id, roleId: r!.id });
}

/** Marks a member verified directly in the database (test setup only; the real path is the admin route). */
export async function verifyMember(db: Database, matric: string) {
  const { eq } = await import("drizzle-orm");
  await db.update(schema.members).set({ verificationStatus: "verified" }).where(eq(schema.members.matricNumber, matric));
}

/** A signed-in member whose matric number an admin has confirmed. */
export async function createVerifiedMember(t: TestApp, overrides: Record<string, unknown> = {}) {
  const u = await createSignedInUser(t, overrides);
  await verifyMember(t.db, u.body.matricNumber as string);
  return u;
}

export const fakeFetch = (impl: (url: string, init: RequestInit) => Promise<Response>) =>
  vi.fn(impl) as unknown as typeof fetch & ReturnType<typeof vi.fn>;

export { createTurnstileVerifier, schema };
