import { count, eq } from "drizzle-orm";
import { pino } from "pino";
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { sessionCookieName } from "../src/auth/auth";
import { createLogMailer, type Mail } from "../src/auth/mailer";
import { PROXY_SECRET_HEADER } from "../src/auth/proxy";
import { DAWRAH_EMAIL, DEMO_ACCOUNTS, seedDemoData } from "../src/demo/seed";
import { createLogger, loggerOptions } from "../src/logger";
import { createTestDb, schema, testEnv } from "./helpers";

const STAGING = "https://staging.example.org";
const SECRET = "staging-proxy-secret-0123456789abcdef01";
const TEST_TURNSTILE_SECRET = "1x0000000000000000000000000000000AA";

/** The staging server's settings: production mode, its own origin, Cloudflare's test Turnstile key. */
const stagingEnv = (overrides: Record<string, string> = {}) =>
  testEnv({
    NODE_ENV: "production",
    SITE_ENV: "staging",
    APP_URL: STAGING,
    TRUSTED_ORIGINS: STAGING,
    NEWSLETTER_CONFIRM_REDIRECT_URL: `${STAGING}/newsletter/confirmed`,
    BACKEND_PROXY_SECRET: SECRET,
    TURNSTILE_SECRET_KEY: TEST_TURNSTILE_SECRET,
    ...overrides,
  });

describe("staging settings", () => {
  it("accept Cloudflare's test Turnstile key on staging only", () => {
    expect(() => stagingEnv()).not.toThrow();
    expect(() => stagingEnv({ SITE_ENV: "production" })).toThrow(/TURNSTILE_SECRET_KEY/);
    expect(() => stagingEnv({ SITE_ENV: "" })).toThrow();
  });

  it("write emails to the log with their links, and send nothing", async () => {
    const lines: string[] = [];
    const log = pino(loggerOptions("info"), { write: (s: string) => void lines.push(s) });
    await createLogMailer(log).send({ to: "tester@example.com", subject: "Confirm your email address", text: "Open https://staging.example.org/x?token=1 to confirm.", html: "" });
    const entry = JSON.parse(lines.at(-1)!) as { to: string; subject: string; links: string[] };
    expect(entry).toMatchObject({ to: "tester@example.com", subject: "Confirm your email address", links: ["https://staging.example.org/x?token=1"] });
  });
});

describe("the staging seed", () => {
  it("fills a database through the production-mode API, behind the proxy secret", async () => {
    const { client, db } = await createTestDb();
    const sent: Mail[] = [];
    const app = await buildApp({
      env: stagingEnv(),
      log: createLogger("silent"),
      db,
      close: () => client.close(),
      mailer: { send: async (mail) => void sent.push(mail) },
      verifyTurnstile: async () => {},
      responseFloorMs: 0,
    });
    await app.ready();
    try {
      await seedDemoData({ app, db, origin: STAGING, password: "staging-demo-password-1", sent, proxySecret: SECRET, secureCookies: true });

      const [{ members }] = (await db.select({ members: count() }).from(schema.members)) as [{ members: number }];
      expect(members).toBeGreaterThan(2);
      const [demo] = await db.select().from(schema.members).where(eq(schema.members.matricNumber, DEMO_ACCOUNTS.verified.matricNumber));
      expect(demo?.verificationStatus).toBe("verified");

      // The demo account signs in with the staging password and gets the production cookie.
      const res = await app.inject({
        method: "POST",
        url: "/api/auth/sign-in/email",
        headers: { origin: STAGING, [PROXY_SECRET_HEADER]: SECRET, "content-type": "application/json" },
        payload: JSON.stringify({ email: DEMO_ACCOUNTS.verified.email, password: "staging-demo-password-1" }),
      });
      expect(res.statusCode).toBe(200);
      expect(String(res.headers["set-cookie"])).toContain(`${sessionCookieName(true)}=`);

      // The Dawrah sample is there too: the three-day participant has a certificate.
      const lookup = await app.inject({
        method: "POST",
        url: "/api/dawrah/lookup",
        headers: { origin: STAGING, [PROXY_SECRET_HEADER]: SECRET, "content-type": "application/json" },
        payload: JSON.stringify({ email: DAWRAH_EMAIL, turnstileToken: "demo" }),
      });
      expect(lookup.statusCode).toBe(200);
      expect(lookup.body).toContain('"certificate"');
    } finally {
      await app.close();
    }
  });
});
