// Local demo only: the real API on an in-memory Postgres (PGlite), with demo accounts and sample
// data, so the portal can be tried on localhost without any database. Everything is lost when it
// stops. Never point this at real data, and never deploy it.
//
//   npx tsx scripts/demo.ts        then open http://localhost:3000/login
//
// The frontend needs BACKEND_URL=http://localhost:10000 in frontend/.env.local, and so does the
// admin dashboard (mssnlautech-admin/.env.local) to leave preview mode.

import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { buildApp } from "../src/app";
import type { Mail } from "../src/auth/mailer";
import type { Database } from "../src/db";
import * as schema from "../src/db/schema";
import { loadEnv } from "../src/env";
import { createLogger } from "../src/logger";

const PORT = 10000;
const ORIGIN = "http://localhost:3000";
/** The admin dashboard (the mssnlautech-admin repo, `npm run dev` on port 3001). */
const ADMIN_ORIGIN = "http://localhost:3001";
const PASSWORD = "salaam-portal-demo-26";

const ACCOUNTS = {
  verified: { email: "demo@example.com", fullName: "Aisha Bello", matricNumber: "2022000101", gender: "female" },
  pending: { email: "pending@example.com", fullName: "Yusuf Ibrahim", matricNumber: "2023000202", gender: "male" },
} as const;

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("The demo server never runs in production.");

  const client = new PGlite();
  const db = drizzle(client, { schema }) as unknown as Database;
  await migrate(drizzle(client, { schema }), { migrationsFolder: "src/db/migrations" });

  const env = loadEnv({
    NODE_ENV: "development",
    PORT: String(PORT),
    LOG_LEVEL: "warn",
    // Never connected to: the in-memory database is handed to the app directly.
    DATABASE_URL: "postgresql://demo:demo@127.0.0.1:1/demo",
    BETTER_AUTH_SECRET: "demo-only-better-auth-secret-0123456789",
    AUDIT_HMAC_SECRET: "demo-only-audit-hmac-secret-9876543210",
    APP_URL: ORIGIN,
    TRUSTED_ORIGINS: `${ORIGIN},${ADMIN_ORIGIN}`,
    TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
    BREVO_API_KEY: "demo",
    MAIL_FROM_ADDRESS: "noreply@example.org",
    MAIL_FROM_NAME: "MSSN LAUTECH",
    BREVO_LIST_ID: "1",
    BREVO_DOI_TEMPLATE_ID: "1",
    NEWSLETTER_CONFIRM_REDIRECT_URL: `${ORIGIN}/newsletter/confirmed`,
    TRUST_PROXY: "false",
  });

  // Emails stay in memory; the console only says that one went out.
  const sent: Mail[] = [];
  const app = await buildApp({
    env,
    log: createLogger("warn"),
    db,
    close: () => client.close(),
    mailer: {
      async send(mail) {
        sent.push(mail);
        process.stdout.write(`  [email] "${mail.subject}" to ${mail.to}\n`);
      },
    },
    verifyTurnstile: async () => {},
    responseFloorMs: 0,
    brevoFetch: async () => new Response("{}", { status: 201 }),
    // No Paystack locally: online payment shows as unavailable.
    paystackFetch: async () => new Response("{}", { status: 503 }),
  });
  await app.ready();

  const call = async (method: "GET" | "POST" | "PUT" | "PATCH", url: string, body?: unknown, cookie?: string) => {
    const headers: Record<string, string> = { origin: ORIGIN, "x-turnstile-token": "demo" };
    if (cookie) headers.cookie = cookie;
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await app.inject({ method, url, headers, payload: body === undefined ? undefined : JSON.stringify(body) });
    if (res.statusCode >= 400) throw new Error(`${method} ${url} answered ${res.statusCode}: ${res.body}`);
    return res;
  };

  // Accounts: register, confirm the email the way the link would, sign in.
  async function account(a: (typeof ACCOUNTS)[keyof typeof ACCOUNTS]) {
    await call("POST", "/api/auth/register", {
      ...a,
      password: PASSWORD,
      confirmPassword: PASSWORD,
      faculty: "Engineering and Technology",
      department: "Computer Engineering",
      level: "300",
      residentialArea: "Under G",
    });
    await app.background.idle();
    const mail = [...sent].reverse().find((m) => m.to === a.email);
    const link = mail && /https?:\/\/\S+/.exec(mail.text);
    if (!link) throw new Error(`no confirmation email for ${a.email}`);
    const url = new URL(link[0]);
    await app.inject({ method: "GET", url: url.pathname + url.search });
    const res = await call("POST", "/api/auth/sign-in/email", { email: a.email, password: PASSWORD });
    const raw = res.headers["set-cookie"];
    const cookie = (Array.isArray(raw) ? raw : [String(raw)]).find((c) => c.startsWith("mssn_session="))?.split(";")[0];
    if (!cookie) throw new Error("no session cookie");
    return cookie;
  }

  const staff = await account(ACCOUNTS.verified);
  await account(ACCOUNTS.pending);

  // The verified demo member is confirmed and a super admin, so it can also load the sample data below.
  const [member] = await db.select({ id: schema.members.id }).from(schema.members).where(eq(schema.members.matricNumber, ACCOUNTS.verified.matricNumber));
  const [superAdmin] = await db.select({ id: schema.roles.id }).from(schema.roles).where(eq(schema.roles.key, "super_admin"));
  await db.update(schema.members).set({ verificationStatus: "verified" }).where(eq(schema.members.id, member!.id));
  await db.insert(schema.memberRoles).values({ memberId: member!.id, roleId: superAdmin!.id });

  // Dues for this session.
  await call("POST", "/api/admin/dues/sessions", { session: "2026/2027", amountNaira: 2000 }, staff);

  // CBT: one practice test open now, one scheduled for next week.
  const bank = [
    { type: "mcq", subject: "Algebra", prompt: "If 3x + 7 = 22, what is x?", options: ["3", "5", "7", "15"], correct: 1, explanation: "3x = 15, so x = 5." },
    { type: "mcq", subject: "Algebra", prompt: "Solve 2x = 18.", options: ["6", "8", "9", "36"], correct: 2, explanation: "x = 18 / 2 = 9." },
    { type: "mcq", subject: "Sets", prompt: "How many subsets does a 4-element set have?", options: ["4", "8", "16", "24"], correct: 2, explanation: "2^4 = 16." },
    { type: "mcq", subject: "Sets", prompt: "A ∩ ∅ equals…", options: ["A", "∅", "The universal set", "A′"], correct: 1, explanation: "Nothing is in the empty set." },
    { type: "short", subject: "Indices", prompt: "Evaluate 2^3 × 2^2.", accepted: ["32", "thirty two"], explanation: "2^(3+2) = 2^5 = 32." },
    { type: "mcq", subject: "Indices", prompt: "What is 5^0?", options: ["0", "1", "5", "Undefined"], correct: 1, explanation: "Any non-zero number to the power 0 is 1." },
  ];
  const nextWeek = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
  for (const test of [
    { slug: "mth101-practice", title: "Practice set", courseCode: "MTH101", description: "Algebra, sets and indices. Try it as often as you like.", durationMinutes: 10, questionCount: 5 },
    { slug: "mth101-mock", title: "Mock CBT", courseCode: "MTH101", description: "Timed mock for the first-semester exam.", durationMinutes: 15, questionCount: 6, opensAt: nextWeek },
  ]) {
    await call("POST", "/api/admin/cbt/tests", { kind: "tutorial", ...test }, staff);
    await call("POST", `/api/admin/cbt/tests/${test.slug}/questions`, { questions: bank }, staff);
    await call("PATCH", `/api/admin/cbt/tests/${test.slug}`, { isPublished: true }, staff);
  }

  // Ticketing for an event that exists on the site, so its page shows a Register button.
  await call(
    "PUT",
    "/api/admin/events/muslim-innovators-summit-2026",
    { title: "Muslim Innovators Summit (MIS 1.0)", startsAt: "2026-12-12T08:00:00.000Z", venue: "Ogbomoso (exact venue shared with ticket holders)", capacity: 200 },
    staff,
  );

  // Welfare: counselors, an emergency request and a counseling thread for the admin inbox.
  for (const c of [
    { name: "Ustadh Abdulhakeem Bello", focus: "Faith & spirituality, family" },
    { name: "Dr Hafsat Oyelade", focus: "Mental health (licensed psychologist)" },
    { name: "Mallam Ishaq Raji", focus: "Financial worries, family", available: false },
  ]) {
    await call("POST", "/api/admin/counselors", c, staff);
  }
  await call(
    "POST",
    "/api/emergency/requests",
    { type: "medical", details: "Admitted at the health centre for malaria and need help with the drug bill before discharge.", amountNaira: 12000, phone: "0803 123 4567" },
    staff,
  );
  await call(
    "POST",
    "/api/counseling/threads",
    { topic: "academic_stress", counselorPreference: "sister", message: "I failed two courses last semester and I'm scared of telling my parents. I can't concentrate on anything." },
    staff,
  );

  // GPA so the dashboard has numbers.
  await call("PUT", "/api/gpa", { cgpa: 3.62, target: 4, unitsCompleted: 96, planner: null }, staff);

  await app.listen({ port: PORT, host: "localhost" });
  process.stdout.write(`
Demo API running on http://localhost:${PORT} (in-memory data, reset on every start)

Open http://localhost:3000/login and sign in with:
  ${ACCOUNTS.verified.email}   / ${PASSWORD}   confirmed member (dues, CBT, tickets, GPA, welfare)
  ${ACCOUNTS.pending.email}  / ${PASSWORD}   awaiting confirmation (locked screens)

Admin dashboard: http://localhost:3001/login, same accounts (demo@ is a super admin; pending@
is waiting in Members for verification).

Online payment is off (no Paystack). Press Ctrl+C to stop.
`);
}

main().catch((err) => {
  process.stderr.write(`Demo failed to start: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
