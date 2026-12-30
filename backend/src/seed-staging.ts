// Fills an empty staging database with the demo data (src/demo/seed.ts): invented members, dues,
// CBT tests, events, GPA and the Dawrah, so the team can test with nothing real in it. mssn-deploy
// --staging runs it after a release starts healthy; it does nothing once the database has members.
//
//   node dist/seed-staging.js
//
// It refuses to run unless SITE_ENV=staging and APP_URL is a staging. host, so it can never write
// to production. The two demo accounts sign in with STAGING_DEMO_PASSWORD (set on the server, in
// /etc/mssn/staging/backend.env).

import { count } from "drizzle-orm";
import { buildApp } from "./app";
import type { Mail } from "./auth/mailer";
import { createDb } from "./db";
import * as schema from "./db/schema";
import { DAWRAH_EMAIL, DAWRAH_ONE_DAY_EMAIL, DEMO_ACCOUNTS, seedDemoData } from "./demo/seed";
import { loadEnv } from "./env";
import { createLogger } from "./logger";

function fail(message: string): never {
  process.stderr.write(`seed-staging: ${message}\n`);
  process.exit(2);
}

if (process.env.SITE_ENV !== "staging") fail("runs on staging only (SITE_ENV=staging)");

let env: ReturnType<typeof loadEnv>;
try {
  env = loadEnv();
} catch (err) {
  // The message names variables and rules only, never values.
  fail((err as Error).message);
}
if (!new URL(env.APP_URL).hostname.startsWith("staging.")) fail("APP_URL must be the staging site");

const password = process.env.STAGING_DEMO_PASSWORD ?? "";
if (password.length < 12) fail("STAGING_DEMO_PASSWORD must be set (at least 12 characters)");

const log = createLogger("warn");
const { db, pool } = createDb(env.DATABASE_URL, log);

const [{ members }] = (await db.select({ members: count() }).from(schema.members)) as [{ members: number }];
if (members > 0) {
  process.stdout.write(`seed-staging: the database already has ${members} members, nothing to do\n`);
  await pool.end();
  process.exit(0);
}

// The confirmation emails stay in memory: the seed reads their links to confirm the accounts.
const sent: Mail[] = [];
const app = await buildApp({
  env,
  log,
  db,
  close: () => pool.end(),
  mailer: { send: async (mail) => void sent.push(mail) },
  verifyTurnstile: async () => {},
  responseFloorMs: 0,
});
try {
  await app.ready();
  await seedDemoData({
    app,
    db,
    origin: env.APP_URL,
    password,
    sent,
    proxySecret: env.BACKEND_PROXY_SECRET,
    secureCookies: env.NODE_ENV === "production",
  });
  process.stdout.write(
    `seed-staging: demo data added. Sign in at ${env.APP_URL}/login as ${DEMO_ACCOUNTS.verified.email} ` +
      `(confirmed, super admin) or ${DEMO_ACCOUNTS.pending.email} (awaiting confirmation). ` +
      `Dawrah lookups: ${DAWRAH_EMAIL}, ${DAWRAH_ONE_DAY_EMAIL}.\n`,
  );
} catch (err) {
  process.stderr.write(`seed-staging: failed: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
} finally {
  await app.close();
}
