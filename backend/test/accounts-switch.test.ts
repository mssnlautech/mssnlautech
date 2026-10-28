import { pino } from "pino";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import Fastify from "fastify";
import { createAccountsSwitch, isMemberAccountPath } from "../src/auth/accounts-switch";
import { PROXY_SECRET_HEADER } from "../src/auth/proxy";
import type { TurnstileVerifier } from "../src/auth/turnstile";
import { loggerOptions } from "../src/logger";
import { GOOD_CAPTCHA, ORIGIN, call, makeApp, registerBody, schema, type TestApp } from "./helpers";

const SECRET = "test-proxy-secret-0123456789abcdef0123";

// Every /api/auth route the backend has, plus invented ones: all closed while the switch is off.
const CLOSED: { method: "GET" | "POST" | "DELETE"; url: string; body?: unknown }[] = [
  { method: "POST", url: "/api/auth/register", body: registerBody() },
  { method: "POST", url: "/api/auth/sign-in/email", body: { email: "someone@example.com", password: "correct-horse-battery-9" } },
  { method: "GET", url: "/api/auth/verify-email?token=abc" },
  { method: "POST", url: "/api/auth/send-verification-email", body: { email: "someone@example.com" } },
  { method: "POST", url: "/api/auth/request-password-reset", body: { email: "someone@example.com" } },
  { method: "POST", url: "/api/auth/reset-password", body: { token: "abc", newPassword: "correct-horse-battery-9" } },
  { method: "POST", url: "/api/auth/change-password", body: { currentPassword: "x", newPassword: "y" } },
  { method: "GET", url: "/api/auth/sessions" },
  { method: "DELETE", url: "/api/auth/sessions/some-id" },
  { method: "POST", url: "/api/auth/sign-out-all" },
  // Deny by default: routes that don't exist (yet) are closed too.
  { method: "POST", url: "/api/auth/some-new-route", body: {} },
  { method: "GET", url: "/api/auth/some-new-route" },
  { method: "GET", url: "/api/auth" },
];

const counts = async (t: TestApp) => ({
  user: (await t.db.select().from(schema.user)).length,
  account: (await t.db.select().from(schema.account)).length,
  members: (await t.db.select().from(schema.members)).length,
  verification: (await t.db.select().from(schema.verification)).length,
  rateLimits: (await t.db.select().from(schema.rateLimits)).length,
});

describe("member accounts switched off", () => {
  let t: TestApp;
  let turnstileCalls = 0;
  const lines: string[] = [];
  const verifyTurnstile: TurnstileVerifier = async () => {
    turnstileCalls += 1;
  };

  beforeAll(async () => {
    const log = pino(loggerOptions("info"), { write: (s: string) => void lines.push(s) });
    t = await makeApp({ log, verifyTurnstile, env: { MEMBER_ACCOUNTS_ENABLED: "false", BACKEND_PROXY_SECRET: SECRET } });
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(() => {
    turnstileCalls = 0;
  });

  it("answers the standard 404 for every /api/auth route except sign-out, and does nothing else", async () => {
    const before = await counts(t);
    for (const r of CLOSED) {
      const res = await call(t, r.method, r.url, r.body, { captcha: GOOD_CAPTCHA, cookie: "__Host-mssn_session=abc" });
      expect(res.statusCode, `${r.method} ${r.url}`).toBe(404);
      expect(JSON.parse(res.body), `${r.method} ${r.url}`).toEqual({ error: { code: "not_found", message: "Not found." }, requestId: res.headers["x-request-id"] });
    }
    await t.settle();
    expect(await counts(t)).toEqual(before);
    expect(t.sent).toEqual([]);
    expect(turnstileCalls).toBe(0);
  });

  it("still refuses a request without the proxy secret with 403, before the switch", async () => {
    const res = await call(t, "POST", "/api/auth/register", registerBody(), { proxySecret: null, captcha: GOOD_CAPTCHA });
    expect(res.statusCode).toBe(403);
  });

  it("leaves sign-out, /api/me, the newsletter, /health and /ready working", async () => {
    expect((await call(t, "POST", "/api/auth/sign-out", {})).statusCode).toBe(200);
    expect((await call(t, "GET", "/api/me")).statusCode).toBe(401);
    expect((await t.app.inject({ method: "GET", url: "/health" })).statusCode).toBe(200);
    expect((await call(t, "GET", "/ready")).statusCode).toBe(200);

    const sub = await call(t, "POST", "/api/newsletter/subscribe", { email: "reader@example.com", website: "", turnstileToken: GOOD_CAPTCHA });
    expect(sub.statusCode).toBe(200);
    expect(turnstileCalls).toBe(1);
  });

  it("is judged by the route a request reaches, and other spellings are not routes at all", async () => {
    for (const url of ["/api/auth/register?x=1", "/api/auth/register/", "//api/auth/register", "/API/auth/register"]) {
      const res = await t.app.inject({
        method: "POST",
        url,
        headers: { [PROXY_SECRET_HEADER]: SECRET, origin: ORIGIN, "content-type": "application/json", "x-turnstile-token": GOOD_CAPTCHA },
        payload: JSON.stringify(registerBody()),
      });
      expect(res.statusCode, url).toBe(404);
    }
    expect(turnstileCalls).toBe(0);
  });
});

describe("member accounts switched on", () => {
  it("serves the account routes as before", async () => {
    const t = await makeApp({ env: { MEMBER_ACCOUNTS_ENABLED: "true" } });
    try {
      const res = await call(t, "POST", "/api/auth/register", registerBody(), { captcha: GOOD_CAPTCHA });
      expect(res.statusCode).toBe(200);
      expect((await call(t, "POST", "/api/auth/some-new-route", {})).statusCode).toBe(404);
      expect((await call(t, "GET", "/api/auth/sessions")).statusCode).toBe(401);
    } finally {
      await t.close();
    }
  });
});

describe("deny by default", () => {
  it("closes a newly registered /api/auth route while off, and opens it while on", async () => {
    for (const enabled of [false, true]) {
      const app = Fastify();
      let handled = 0;
      app.addHook("onRequest", createAccountsSwitch(enabled));
      app.setNotFoundHandler((request, reply) => reply.status(404).send({ error: { code: "not_found", message: "Not found." }, requestId: request.id }));
      app.post("/api/auth/some-new-route", async () => {
        handled += 1;
        return { ok: true };
      });
      app.post("/api/auth/sign-out", async () => ({ ok: true }));
      try {
        const res = await app.inject({ method: "POST", url: "/api/auth/some-new-route" });
        expect(res.statusCode, `enabled=${enabled}`).toBe(enabled ? 200 : 404);
        expect(handled).toBe(enabled ? 1 : 0);
        if (!enabled) expect(JSON.parse(res.body)).toMatchObject({ error: { code: "not_found" } });
        expect((await app.inject({ method: "POST", url: "/api/auth/sign-out" })).statusCode).toBe(200);
      } finally {
        await app.close();
      }
    }
  });
});

describe("isMemberAccountPath", () => {
  it("covers /api/auth and everything under it except sign-out", () => {
    for (const p of ["/api/auth", "/api/auth/register", "/api/auth/sessions/:id", "/api/auth/some-new-route"]) expect(isMemberAccountPath(p), p).toBe(true);
    for (const p of ["/api/auth/sign-out", "/api/me", "/api/newsletter/subscribe", "/api/authx", "/health", "/ready"]) expect(isMemberAccountPath(p), p).toBe(false);
  });
});
