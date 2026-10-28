import { createHash } from "node:crypto";
import { request as httpRequest } from "node:http";
import Fastify from "fastify";
import { pino } from "pino";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { hashIp } from "../src/auth/audit";
import { PROXY_SECRET_HEADER, proxySecretMatches } from "../src/auth/proxy";
import { limiterKey } from "../src/auth/rate-limit";
import { QuietHealthLogController } from "../src/lib/log-controller";
import { loggerOptions } from "../src/logger";
import { call, createVerifiedUser, makeApp, schema, signIn, type TestApp } from "./helpers";

const SECRET = "test-proxy-secret-0123456789abcdef0123";
const FORGED = "6.6.6.6";

// One app with the proxy secret configured, as in production. Logs are captured.
const lines: string[] = [];
let t: TestApp;
beforeAll(async () => {
  const log = pino(loggerOptions("debug"), { write: (s: string) => void lines.push(s) });
  t = await makeApp({ log, env: { BACKEND_PROXY_SECRET: SECRET } });
});
afterAll(async () => {
  await t.close();
});
beforeEach(() => {
  lines.length = 0;
});

const subscribe = (opts: { ip: string; proxySecret?: string | null; headers?: Record<string, string> }) =>
  call(t, "POST", "/api/newsletter/subscribe", { email: `reader${Date.now()}${Math.random()}@example.com`, website: "", turnstileToken: "good-captcha-token" }, opts);

const rateLimitKeys = async () => (await t.db.select({ key: schema.rateLimits.key }).from(schema.rateLimits)).map((r) => r.key);
const logged = () => lines.map((l) => JSON.parse(l) as Record<string, unknown>);

describe("proxy secret", () => {
  it("refuses a forged X-Forwarded-For without the secret, with the standard 403 and no reason", async () => {
    const before = await rateLimitKeys();
    const res = await subscribe({ ip: FORGED, proxySecret: null });
    expect(res.statusCode).toBe(403);
    const body = JSON.parse(res.body) as { error: { code: string; message: string }; requestId: string };
    expect(body.error).toEqual({ code: "forbidden", message: "This request was blocked." });
    expect(body.requestId).toBe(res.headers["x-request-id"]);
    expect(res.body.toLowerCase()).not.toMatch(/secret|proxy|header/);
    // Refused before any route ran: nothing was counted against the forged address.
    expect(await rateLimitKeys()).toEqual(before);
  });

  it("refuses a wrong secret of any length, an empty one and a repeated header", async () => {
    for (const proxySecret of ["", "x", SECRET.slice(0, -1), `${SECRET}x`, SECRET.toUpperCase()]) {
      const res = await subscribe({ ip: FORGED, proxySecret });
      expect(res.statusCode, JSON.stringify(proxySecret)).toBe(403);
    }
    const twice = await t.app.inject({
      method: "POST",
      url: "/api/newsletter/subscribe",
      headers: { [PROXY_SECRET_HEADER]: [SECRET, SECRET], origin: "http://localhost:3000", "content-type": "application/json" },
      payload: "{}",
    });
    expect(twice.statusCode).toBe(403);
  });

  it("logs a warning with the request id and path only, never the presented or real secret", async () => {
    const res = await subscribe({ ip: FORGED, proxySecret: "WRONG-SECRET-VALUE-0123456789abcdef" });
    const warn = logged().find((l) => l.msg === "request without a valid proxy secret refused");
    expect(warn).toMatchObject({ level: 40, path: "/api/newsletter/subscribe", reqId: res.headers["x-request-id"] });
    const out = lines.join("");
    expect(out).not.toContain("WRONG-SECRET-VALUE");
    expect(out).not.toContain(SECRET);
  });

  it("with the secret, uses the forwarded address as the client IP for rate limits", async () => {
    const res = await subscribe({ ip: FORGED });
    expect(res.statusCode).toBe(200);
    expect(await rateLimitKeys()).toContain(limiterKey(t.env.AUDIT_HMAC_SECRET, "newsletter:ip", FORGED));
    const accepted = logged().find((l) => l.msg === "proxy secret accepted");
    expect(accepted).toMatchObject({ level: 20, clientIp: FORGED });
  });

  it("with the secret, uses the forwarded address for the audit log's IP hash", async () => {
    const user = await createVerifiedUser(t);
    const ip = "203.0.113.77";
    expect((await signIn(t, user.email, user.password, { ip })).res.statusCode).toBe(200);
    await t.settle();
    const rows = await t.db.select({ action: schema.auditLog.action, ipHash: schema.auditLog.ipHash }).from(schema.auditLog);
    expect(rows.filter((r) => r.action === "auth.sign_in").map((r) => r.ipHash)).toContain(hashIp(t.env.AUDIT_HMAC_SECRET, ip));
  });

  it("covers every path except the health check, including unknown ones and readiness", async () => {
    const health = await t.app.inject({ method: "GET", url: "/health", headers: { "x-forwarded-for": FORGED } });
    expect(health.statusCode).toBe(200);
    for (const url of ["/ready", "/api/me", "/api/nope", "/nope", "//api/me", "/health/", "/health/../api/me"]) {
      const res = await t.app.inject({ method: "GET", url, headers: { "x-forwarded-for": FORGED } });
      expect(res.statusCode, url).toBe(403);
    }
    // With the secret, an unknown path is an ordinary 404.
    expect((await call(t, "GET", "/api/nope")).statusCode).toBe(404);
  });

  it("keys the global limiter on the verified client IP, not on the proxy's address", async () => {
    // 100 a minute per client. Through one proxy peer, distinct clients must not share a bucket.
    const many = await makeApp({ env: { BACKEND_PROXY_SECRET: SECRET } });
    try {
      const distinct = [];
      for (let i = 0; i < 110; i++) distinct.push((await call(many, "GET", "/api/me", undefined, { ip: `198.51.100.${i}` })).statusCode);
      expect(distinct.filter((s) => s === 429)).toHaveLength(0);
      const same = [];
      for (let i = 0; i < 110; i++) same.push((await call(many, "GET", "/api/me", undefined, { ip: "198.51.100.250" })).statusCode);
      expect(same.filter((s) => s === 429).length).toBeGreaterThan(0);
    } finally {
      await many.close();
    }
  });

  it("does not log the forwarded address before the secret is checked", async () => {
    await subscribe({ ip: FORGED, proxySecret: null });
    const incoming = logged().find((l) => l.msg === "incoming request") as { req?: { remoteAddress?: string } } | undefined;
    expect(incoming?.req?.remoteAddress).not.toBe(FORGED);
    expect(lines.join("")).not.toContain(FORGED);
  });
});

describe("proxy secret refusal reasons", () => {
  const SUPPLIED = "SUPPLIED-HEADER-VALUE-0123456789abcdef";
  const refusals = () => logged().filter((l) => l.msg === "request without a valid proxy secret refused");

  // Neither the configured secret nor anything the client sent may appear in any log line.
  const expectNoSecretsLogged = () => {
    const out = lines.join("");
    for (const v of [SECRET, SUPPLIED]) expect(out).not.toContain(v);
  };

  /** A real HTTP request, so a repeated header reaches the server as separate header lines. */
  // Listens once; afterAll's t.close() closes the server.
  let port: string | undefined;
  const rawGet = async (path: string, secretValues: string[]) => {
    port ??= new URL(await t.app.listen({ host: "127.0.0.1", port: 0 })).port;
    return new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = httpRequest(
        { host: "127.0.0.1", port, path, method: "GET", agent: false, headers: { [PROXY_SECRET_HEADER]: secretValues } },
        (res) => {
          let body = "";
          res.setEncoding("utf8");
          res.on("data", (chunk: string) => (body += chunk));
          res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
        },
      );
      req.on("error", reject);
      req.end();
    });
  };

  it('logs reason "missing" when there is no header', async () => {
    const res = await t.app.inject({ method: "GET", url: "/api/me" });
    expect(res.statusCode).toBe(403);
    expect(refusals()).toEqual([expect.objectContaining({ level: 40, path: "/api/me", reason: "missing", reqId: res.headers["x-request-id"] })]);
    expectNoSecretsLogged();
  });

  it('logs reason "mismatch" for a wrong or empty value', async () => {
    for (const value of [SUPPLIED, "", SECRET.slice(0, -1), `${SECRET} `]) {
      lines.length = 0;
      const res = await t.app.inject({ method: "GET", url: "/api/me", headers: { [PROXY_SECRET_HEADER]: value } });
      expect(res.statusCode, JSON.stringify(value)).toBe(403);
      expect(refusals().map((l) => l.reason), JSON.stringify(value)).toEqual(["mismatch"]);
      expectNoSecretsLogged();
    }
  });

  it('logs reason "repeated" when the header is sent more than once, even with the right value', async () => {
    for (const values of [[SECRET, SECRET], [SUPPLIED, SECRET]]) {
      lines.length = 0;
      const res = await rawGet("/api/me", values);
      expect(res.status).toBe(403);
      expect(JSON.parse(res.body)).toMatchObject({ error: { code: "forbidden", message: "This request was blocked." } });
      expect(refusals().map((l) => l.reason)).toEqual(["repeated"]);
      expectNoSecretsLogged();
    }
  });

  it("keeps the log line to the path, reason and request id", async () => {
    await t.app.inject({ method: "GET", url: "/api/me?x=1", headers: { [PROXY_SECRET_HEADER]: SUPPLIED } });
    const [line] = refusals();
    expect(Object.keys(line!).sort()).toEqual(["level", "msg", "path", "reason", "reqId", "service", "time"].sort());
    expect(line!.path).toBe("/api/me");
  });

  it("logs no refusal and no secret for the right value", async () => {
    const res = await call(t, "GET", "/api/me");
    expect(res.statusCode).toBe(401);
    expect(refusals()).toEqual([]);
    expectNoSecretsLogged();
  });
});

describe("request logging", () => {
  const requestLines = () => logged().filter((l) => l.msg === "incoming request" || l.msg === "request completed");

  it("writes no request lines for GET and HEAD /health, which still skips the proxy secret", async () => {
    for (const method of ["GET", "HEAD"] as const) {
      for (const url of ["/health", "/health?probe=1"]) {
        const res = await t.app.inject({ method, url });
        expect(res.statusCode, `${method} ${url}`).toBe(200);
      }
    }
    expect(lines).toEqual([]);
  });

  it("still logs both request lines and the refusal warning for /ready and /api/me without the secret", async () => {
    for (const url of ["/ready", "/api/me"]) {
      lines.length = 0;
      const res = await t.app.inject({ method: "GET", url });
      expect(res.statusCode, url).toBe(403);
      const reqId = res.headers["x-request-id"];
      expect(requestLines().map((l) => [l.msg, l.reqId]), url).toEqual([
        ["incoming request", reqId],
        ["request completed", reqId],
      ]);
      expect(logged().find((l) => l.msg === "request without a valid proxy secret refused"), url).toMatchObject({ level: 40, path: url });
    }
  });

  it("still logs request lines for a path that only looks like the health check", async () => {
    const res = await t.app.inject({ method: "GET", url: "/health/" });
    expect(res.statusCode).toBe(403);
    expect(requestLines().map((l) => l.msg)).toEqual(["incoming request", "request completed"]);
  });

  it("still logs a /health response of 400 or above", async () => {
    const out: string[] = [];
    const app = Fastify({
      loggerInstance: pino(loggerOptions("info"), { write: (s: string) => void out.push(s) }),
      logController: new QuietHealthLogController(),
    });
    app.get("/health", async (_request, reply) => reply.status(503).send({ status: "down" }));
    try {
      expect((await app.inject({ method: "GET", url: "/health" })).statusCode).toBe(503);
      const msgs = out.map((l) => JSON.parse(l) as { msg: string; res?: { statusCode?: number } });
      expect(msgs.find((l) => l.msg === "request completed")?.res?.statusCode).toBe(503);
    } finally {
      await app.close();
    }
  });
});

describe("proxy secret: development without a secret", () => {
  it("skips the check and believes X-Forwarded-For per TRUST_PROXY", async () => {
    const dev = await makeApp({ env: { NODE_ENV: "development" } });
    try {
      const res = await call(dev, "POST", "/api/newsletter/subscribe", { email: "dev-reader@example.com", website: "", turnstileToken: "good-captcha-token" }, { ip: FORGED });
      expect(res.statusCode).toBe(200);
      const keys = (await dev.db.select({ key: schema.rateLimits.key }).from(schema.rateLimits)).map((r) => r.key);
      expect(keys).toContain(limiterKey(dev.env.AUDIT_HMAC_SECRET, "newsletter:ip", FORGED));
    } finally {
      await dev.close();
    }
  });
});

describe("proxySecretMatches", () => {
  const expected = createHash("sha256").update(SECRET).digest();
  it("accepts only the exact value", () => {
    expect(proxySecretMatches(expected, SECRET)).toBe(true);
    for (const v of [undefined, "", " ", `${SECRET} `, SECRET.slice(1), [SECRET]]) expect(proxySecretMatches(expected, v as string | string[] | undefined)).toBe(false);
  });
});
