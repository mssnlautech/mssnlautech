import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  GOOD_CAPTCHA,
  ORIGIN,
  STRONG_PASSWORD,
  call,
  createSignedInUser,
  createTurnstileVerifier,
  createVerifiedUser,
  fakeFetch,
  lastMailTo,
  makeApp,
  register,
  registerBody,
  schema,
  signIn,
  type TestApp,
} from "./helpers";

let t: TestApp;
beforeAll(async () => {
  t = await makeApp();
});
afterAll(async () => {
  await t.close();
});

/** Status and body with the per-request id removed, so two responses can be compared. */
const shape = (res: { statusCode: number; body: string }) => {
  const body = JSON.parse(res.body) as Record<string, unknown>;
  delete body.requestId;
  return { status: res.statusCode, body };
};

describe("CSRF: Origin check on state-changing requests", () => {
  const writes = ["POST", "PUT", "DELETE"] as const;

  it("rejects a missing Origin on every state-changing method", async () => {
    for (const method of writes) {
      const res = await call(t, method, "/api/auth/sign-out-all", method === "DELETE" ? undefined : {}, { origin: null });
      expect(res.statusCode, method).toBe(403);
      expect(res.json().error.code).toBe("invalid_origin");
    }
  });

  it("rejects an Origin that is not trusted, including look-alikes and null", async () => {
    for (const origin of ["https://evil.example", "http://localhost:3001", "http://localhost:3000.evil.example", "null", "http://localhost:3000/"]) {
      const res = await call(t, "POST", "/api/auth/sign-in/email", { email: "a@example.com", password: "x" }, { origin });
      expect(res.statusCode, origin).toBe(403);
      expect(res.json().error.code).toBe("invalid_origin");
    }
  });

  it("applies to routes that do not exist too, and lets a trusted Origin through to normal handling", async () => {
    expect((await call(t, "POST", "/nope", {}, { origin: null })).statusCode).toBe(403);
    expect((await call(t, "POST", "/nope", {}, { origin: ORIGIN })).statusCode).toBe(404);
    const ok = await call(t, "POST", "/api/auth/sign-in/email", { email: "a@example.com", password: "x" }, { origin: ORIGIN });
    expect(ok.statusCode).toBe(401);
  });

  it("does not apply to safe methods", async () => {
    expect((await call(t, "GET", "/health", undefined, { origin: null })).statusCode).toBe(200);
  });
});

describe("Cloudflare Turnstile", () => {
  it("refuses sign-up with a missing or failed token and creates nothing", async () => {
    const before = (await t.db.select().from(schema.user)).length;
    for (const captcha of [null, "", "bad-token"]) {
      const res = await call(t, "POST", "/api/auth/register", registerBody(), { captcha });
      expect(res.statusCode, String(captcha)).toBe(400);
      expect(res.json().error.code).toBe("captcha_failed");
    }
    expect((await t.db.select().from(schema.user)).length).toBe(before);
  });

  it("refuses a password reset request with a missing or failed token and sends nothing", async () => {
    const u = await createVerifiedUser(t);
    const sentBefore = t.sent.length;
    for (const captcha of [null, "bad-token"]) {
      const res = await call(t, "POST", "/api/auth/request-password-reset", { email: u.email }, { captcha });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("captcha_failed");
    }
    await t.settle();
    expect(t.sent.length).toBe(sentBefore);
  });

  it("is not required for sign-in", async () => {
    const u = await createVerifiedUser(t);
    expect((await signIn(t, u.email, u.password)).res.statusCode).toBe(200);
  });

  describe("verifier (talks to Cloudflare)", () => {
    const pass = () => new Response(JSON.stringify({ success: true }), { status: 200 });

    it("sends the secret, the token and the client IP, and accepts success: true", async () => {
      const f = fakeFetch(async () => pass());
      await createTurnstileVerifier("the-secret", f)("tok", "203.0.113.5");
      const [url, init] = f.mock.calls[0] as [string, RequestInit];
      expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
      const form = init.body as URLSearchParams;
      expect(form.get("secret")).toBe("the-secret");
      expect(form.get("response")).toBe("tok");
      expect(form.get("remoteip")).toBe("203.0.113.5");
    });

    it("rejects success: false and malformed replies", async () => {
      for (const reply of [{ success: false }, {}, [], "yes", null]) {
        const f = fakeFetch(async () => new Response(JSON.stringify(reply), { status: 200 }));
        await expect(createTurnstileVerifier("s", f)("tok", "1.1.1.1")).rejects.toMatchObject({ statusCode: expect.any(Number) });
      }
    });

    it("fails closed when Cloudflare is unreachable, slow, erroring or sends junk", async () => {
      const cases = [
        fakeFetch(async () => {
          throw new Error("network down");
        }),
        fakeFetch(async () => new Response("oops", { status: 500 })),
        fakeFetch(async () => new Response("not json", { status: 200 })),
        fakeFetch(async () => {
          throw new DOMException("timed out", "TimeoutError");
        }),
      ];
      for (const f of cases) {
        await expect(createTurnstileVerifier("s", f)("tok", "1.1.1.1")).rejects.toMatchObject({ statusCode: 503, code: "captcha_unavailable" });
      }
    });

    it("rejects an absent, empty or oversized token without calling Cloudflare", async () => {
      const f = fakeFetch(async () => pass());
      const verify = createTurnstileVerifier("s", f);
      for (const token of [undefined, "", "x".repeat(2049)]) {
        await expect(verify(token, "1.1.1.1")).rejects.toMatchObject({ statusCode: 400 });
      }
      expect(f).not.toHaveBeenCalled();
    });
  });
});

describe("disposable email addresses", () => {
  it("are rejected at sign-up, including subdomains, and nothing is created or sent", async () => {
    const before = (await t.db.select().from(schema.user)).length;
    const sentBefore = t.sent.length;
    for (const domain of ["mailinator.com", "guerrillamail.com", "sub.mailinator.com", "MAILINATOR.COM"]) {
      const res = await register(t, registerBody({ email: `someone@${domain}` }));
      expect(res.statusCode, domain).toBe(400);
      expect(res.json().error.code).toBe("validation_error");
      expect(res.json().error.issues[0].path).toBe("email");
    }
    await t.settle();
    expect((await t.db.select().from(schema.user)).length).toBe(before);
    expect(t.sent.length).toBe(sentBefore);
  });

  it("allows ordinary providers and school addresses alike", async () => {
    for (const domain of ["gmail.com", "outlook.com", "student.lautech.edu.ng", "example.org"]) {
      const res = await register(t, registerBody({ email: `person@${domain}` }));
      expect(res.statusCode, domain).toBe(200);
    }
  });
});

describe("account enumeration", () => {
  it("sign-up answers identically for a new address, a registered one, an unconfirmed one and a taken matric number", async () => {
    const existing = await createVerifiedUser(t);
    const unconfirmed = registerBody();
    await register(t, unconfirmed);
    const taken = await createVerifiedUser(t);

    const fresh = shape(await register(t, registerBody()));
    const verified = shape(await register(t, registerBody({ email: existing.email })));
    const unconf = shape(await register(t, registerBody({ email: unconfirmed.email as string })));
    const matric = shape(await register(t, registerBody({ matricNumber: taken.body.matricNumber })));

    expect(fresh.status).toBe(200);
    expect(verified).toEqual(fresh);
    expect(unconf).toEqual(fresh);
    expect(matric).toEqual(fresh);
  });

  it("sends the outcome only to the address owner, and never says which detail clashed", async () => {
    const existing = await createVerifiedUser(t);
    const takenMatric = await createVerifiedUser(t);
    t.sent.length = 0;

    await register(t, registerBody({ email: existing.email }));
    const newcomer = registerBody({ matricNumber: takenMatric.body.matricNumber });
    await register(t, newcomer);
    await t.settle();

    expect(lastMailTo(t, existing.email)?.subject).toMatch(/already|tried to register/i);
    const incomplete = lastMailTo(t, newcomer.email as string)!;
    expect(incomplete.subject).toMatch(/could not complete/i);
    expect(incomplete.text.toLowerCase()).not.toContain("matric");
    expect(incomplete.text).not.toContain(takenMatric.body.matricNumber as string);
    // No account exists for the clashing registration, so no confirmation link was issued.
    expect(incomplete.text).not.toMatch(/verify-email/);
  });

  it("password reset answers identically whether or not the address has an account", async () => {
    const u = await createVerifiedUser(t);
    const known = shape(await call(t, "POST", "/api/auth/request-password-reset", { email: u.email }, { captcha: GOOD_CAPTCHA }));
    const unknown = shape(await call(t, "POST", "/api/auth/request-password-reset", { email: "nobody-here@example.com" }, { captcha: GOOD_CAPTCHA }));
    expect(known.status).toBe(200);
    expect(unknown).toEqual(known);
    await t.settle();
    expect(lastMailTo(t, "nobody-here@example.com")).toBeUndefined();
  });

  it("sign-in answers identically for a wrong password and an unknown address", async () => {
    const u = await createVerifiedUser(t);
    const wrong = shape((await signIn(t, u.email, "definitely-wrong-1")).res);
    const unknown = shape((await signIn(t, "ghost@example.com", "definitely-wrong-1")).res);
    expect(wrong.status).toBe(401);
    expect(unknown).toEqual(wrong);
  });

  it("resend verification answers identically for unconfirmed, confirmed and unknown addresses", async () => {
    const unconfirmed = registerBody();
    await register(t, unconfirmed);
    const confirmed = await createVerifiedUser(t);
    const a = shape(await call(t, "POST", "/api/auth/send-verification-email", { email: unconfirmed.email }));
    const b = shape(await call(t, "POST", "/api/auth/send-verification-email", { email: confirmed.email }));
    const c = shape(await call(t, "POST", "/api/auth/send-verification-email", { email: "ghost2@example.com" }));
    expect(a.status).toBe(200);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
  });

  it("holds the slow endpoints to a minimum response time so presence cannot be timed", async () => {
    const slow = await makeApp({ floorMs: 300 });
    try {
      const existing = await createVerifiedUser(slow);
      const timed = async (fn: () => Promise<unknown>) => {
        const start = performance.now();
        await fn();
        return performance.now() - start;
      };
      const newcomer = await timed(() => register(slow, registerBody()));
      const duplicate = await timed(() => register(slow, registerBody({ email: existing.email })));
      const resetKnown = await timed(() => call(slow, "POST", "/api/auth/request-password-reset", { email: existing.email }, { captcha: GOOD_CAPTCHA }));
      const resetUnknown = await timed(() => call(slow, "POST", "/api/auth/request-password-reset", { email: "zz@example.com" }, { captcha: GOOD_CAPTCHA }));
      for (const ms of [newcomer, duplicate, resetKnown, resetUnknown]) expect(ms).toBeGreaterThanOrEqual(290);
    } finally {
      await slow.close();
    }
  });
});

describe("rate limiting (stored in Postgres)", () => {
  it("slows guessing against one account from one address, with a Retry-After", async () => {
    const u = await createVerifiedUser(t);
    const ip = "198.51.100.10";
    for (let i = 0; i < 8; i++) expect((await signIn(t, u.email, "wrong-password-1", { ip })).res.statusCode).toBe(401);
    const blocked = await signIn(t, u.email, u.password, { ip }); // even the right password is held back
    expect(blocked.res.statusCode).toBe(429);
    expect(blocked.res.json().error.code).toBe("rate_limited");
    expect(Number(blocked.res.headers["retry-after"])).toBeGreaterThan(0);
  });

  it("cannot be used to lock the real owner out: another address still signs in", async () => {
    const u = await createVerifiedUser(t);
    const attacker = "198.51.100.20";
    for (let i = 0; i < 9; i++) await signIn(t, u.email, "wrong-password-1", { ip: attacker });
    expect((await signIn(t, u.email, "wrong-password-1", { ip: attacker })).res.statusCode).toBe(429);
    const owner = await signIn(t, u.email, u.password, { ip: "192.0.2.33" });
    expect(owner.res.statusCode).toBe(200);
  });

  it("limits sign-ups per email address and per IP", async () => {
    const email = "repeat@example.com";
    const results: number[] = [];
    for (let i = 0; i < 6; i++) results.push((await register(t, registerBody({ email }), { ip: `198.51.100.${40 + i}` })).statusCode);
    expect(results.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
    expect(results[5]).toBe(429);

    const ip = "198.51.100.99";
    const byIp: number[] = [];
    for (let i = 0; i < 31; i++) byIp.push((await register(t, registerBody(), { ip })).statusCode);
    expect(byIp[30]).toBe(429);
  });

  it("limits password reset requests per email address and verification resends", async () => {
    const u = await createVerifiedUser(t);
    const codes: number[] = [];
    for (let i = 0; i < 4; i++) codes.push((await call(t, "POST", "/api/auth/request-password-reset", { email: u.email }, { captcha: GOOD_CAPTCHA, ip: `198.51.100.${120 + i}` })).statusCode);
    expect(codes).toEqual([200, 200, 200, 429]);

    const r: number[] = [];
    for (let i = 0; i < 4; i++) r.push((await call(t, "POST", "/api/auth/send-verification-email", { email: u.email }, { ip: `198.51.100.${140 + i}` })).statusCode);
    expect(r).toEqual([200, 200, 200, 429]);
  });

  it("survives a restart: a new app on the same database is still blocked", async () => {
    const email = "persist@example.com";
    const ip = "198.51.100.200";
    for (let i = 0; i < 9; i++) await signIn(t, email, "wrong-password-1", { ip });
    const second = await makeApp({ db: t.db });
    try {
      expect((await signIn(second, email, "wrong-password-1", { ip })).res.statusCode).toBe(429);
    } finally {
      await second.app.background.idle();
    }
  });

  it("stores neither IP addresses nor email addresses", async () => {
    const rows = await t.db.select().from(schema.rateLimits);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.key).toMatch(/^[0-9a-f]{64}$/);
      expect(r.key).not.toContain("@");
    }
  });
});

describe("only the intended Better Auth endpoints are reachable", () => {
  it("answers 404 for everything else", async () => {
    const posts = ["/api/auth/sign-up/email", "/api/auth/update-user", "/api/auth/change-email", "/api/auth/delete-user", "/api/auth/sign-in/social", "/api/auth/revoke-sessions", "/api/auth/revoke-session", "/api/auth/revoke-other-sessions", "/api/auth/refresh-token", "/api/auth/verify-password"];
    for (const url of posts) expect((await call(t, "POST", url, {})).statusCode, url).toBe(404);
    for (const url of ["/api/auth/get-session", "/api/auth/list-sessions", "/api/auth/ok", "/api/auth/error", "/api/auth/reset-password/abc"]) {
      expect((await call(t, "GET", url)).statusCode, url).toBe(404);
    }
  });

  it("cannot create an account through Better Auth's own sign-up", async () => {
    const before = (await t.db.select().from(schema.user)).length;
    await call(t, "POST", "/api/auth/sign-up/email", { email: "sneaky@example.com", password: STRONG_PASSWORD, name: "Sneaky" });
    expect((await t.db.select().from(schema.user)).length).toBe(before);
  });
});

describe("request handling", () => {
  it("rejects oversized bodies", async () => {
    const res = await call(t, "POST", "/api/auth/sign-in/email", { email: "a@example.com", password: "x".repeat(200_000) });
    expect(res.statusCode).toBe(413);
  });

  it("returns the standard error shape and no internals for bad input", async () => {
    const res = await call(t, "POST", "/api/auth/sign-in/email", "{not json");
    expect(res.statusCode).toBe(400);
    expect(Object.keys(res.json()).sort()).toEqual(["error", "requestId"]);
    expect(res.body).not.toMatch(/stack|node_modules|\.ts:/i);
  });

  it("requires a session for anything outside the public allowlist", async () => {
    for (const [method, url] of [
      ["GET", "/api/me"],
      ["GET", "/api/auth/sessions"],
      ["POST", "/api/auth/change-password"],
      ["PUT", "/api/admin/members/2022000001/verification"],
    ] as const) {
      const res = await call(t, method, url, method === "GET" ? undefined : {});
      expect(res.statusCode, `${method} ${url}`).toBe(401);
    }
  });

  it("a signed-out cookie stops working", async () => {
    const u = await createSignedInUser(t);
    await call(t, "POST", "/api/auth/sign-out", {}, { cookie: u.cookie });
    expect((await call(t, "GET", "/api/me", undefined, { cookie: u.cookie })).statusCode).toBe(401);
  });
});
