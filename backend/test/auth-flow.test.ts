import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  STRONG_PASSWORD,
  call,
  createSignedInUser,
  createVerifiedUser,
  lastMailTo,
  linkIn,
  makeApp,
  proxyHeaders,
  register,
  registerBody,
  schema,
  sessionCookie,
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

describe("registration", () => {
  it("creates the auth user, credential account and member profile together, with a lower-cased trimmed email", async () => {
    const body = registerBody({ email: "  Mixed.Case@Example.COM " });
    const res = await register(t, body);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: "ok" });
    await t.settle();

    const [u] = await t.db.select().from(schema.user).where(eq(schema.user.email, "mixed.case@example.com"));
    expect(u).toBeDefined();
    expect(u!.emailVerified).toBe(false);
    const accounts = await t.db.select().from(schema.account).where(eq(schema.account.userId, u!.id));
    expect(accounts).toHaveLength(1);
    expect(accounts[0]!.password).not.toContain(STRONG_PASSWORD); // a hash, never the password
    const [m] = await t.db.select().from(schema.members).where(eq(schema.members.userId, u!.id));
    expect(m).toMatchObject({ matricNumber: body.matricNumber, verificationStatus: "unverified" });

    expect(lastMailTo(t, "mixed.case@example.com")?.subject).toMatch(/confirm/i);
  });

  it("leaves no auth user behind when the profile cannot be created (taken matric number)", async () => {
    const first = registerBody();
    await register(t, first);
    const before = await t.db.select().from(schema.user);

    const second = registerBody({ matricNumber: first.matricNumber });
    const res = await register(t, second);
    expect(res.statusCode).toBe(200);
    await t.settle();

    const after = await t.db.select().from(schema.user);
    expect(after).toHaveLength(before.length); // rolled back as a whole: no orphan user
    expect(after.some((u) => u.email === second.email)).toBe(false);
  });

  it("validates the profile on the server", async () => {
    const bad = [
      { matricNumber: "123" },
      { matricNumber: "1999000001" },
      { faculty: "Made Up Faculty" },
      { level: "700" },
      { gender: "other" },
      { residentialArea: "Mars" },
      { fullName: "<script>alert(1)</script>" },
      { password: "short" },
      { password: "password123" }, // common
      { password: "a".repeat(129) },
      { email: "not-an-email" },
      { confirmPassword: "different-password-1" },
    ];
    for (const override of bad) {
      const res = await register(t, registerBody(override));
      expect(res.statusCode, JSON.stringify(override)).toBe(400);
      expect(res.json().error.code).toBe("validation_error");
    }
  });
});

describe("isolated first-admin setup", () => {
  const setupToken = "test-initial-admin-setup-token-0123456789";
  let setupApp: TestApp;

  beforeAll(async () => {
    setupApp = await makeApp({ env: { INITIAL_ADMIN_SETUP_TOKEN: setupToken } });
  });
  afterAll(async () => {
    await setupApp.close();
  });

  it("allows exactly one first administrator, verifies email before sign-in, and closes setup", async () => {
    const available = await call(setupApp, "GET", "/api/auth/first-admin-setup");
    expect(available.json()).toEqual({ available: true });

    const body = registerBody({ email: "first.admin@example.org" });
    const rejected = await call(
      setupApp,
      "POST",
      "/api/auth/first-admin-setup",
      { ...body, setupToken: "wrong-setup-token" },
      { captcha: "good-captcha-token" },
    );
    expect(rejected.statusCode).toBe(403);

    const created = await call(
      setupApp,
      "POST",
      "/api/auth/first-admin-setup",
      { ...body, setupToken },
      { captcha: "good-captcha-token" },
    );
    expect(created.statusCode).toBe(200);
    await setupApp.settle();

    const blocked = await signIn(setupApp, body.email as string, STRONG_PASSWORD);
    expect(blocked.res.statusCode).toBe(403);
    expect(blocked.res.json().error.code).toBe("email_not_verified");

    const verificationLink = linkIn(lastMailTo(setupApp, body.email as string)!);
    const verification = await setupApp.app.inject({ method: "GET", url: verificationLink.pathname + verificationLink.search });
    expect(verification.statusCode).toBe(302);

    const signedIn = await signIn(setupApp, body.email as string, STRONG_PASSWORD);
    expect(signedIn.res.statusCode).toBe(200);
    const me = await call(setupApp, "GET", "/api/me", undefined, { cookie: signedIn.cookie });
    expect(me.json().roles).toContain("super_admin");

    expect((await call(setupApp, "GET", "/api/auth/first-admin-setup")).json()).toEqual({ available: false });
    const second = await call(
      setupApp,
      "POST",
      "/api/auth/first-admin-setup",
      { ...registerBody({ email: "second.admin@example.org", matricNumber: "2024999001" }), setupToken },
      { captcha: "good-captcha-token" },
    );
    expect(second.statusCode).toBe(410);
    expect((await setupApp.db.select().from(schema.user)).map((row) => row.email)).toEqual(["first.admin@example.org"]);
  });

  it("keeps the setup page closed when no setup token is configured", async () => {
    const noTokenApp = await makeApp({ env: { INITIAL_ADMIN_SETUP_TOKEN: "" } });
    try {
      const status = await call(noTokenApp, "GET", "/api/auth/first-admin-setup");
      expect(status.json()).toEqual({ available: false });
    } finally {
      await noTokenApp.close();
    }
  });

  it("allows only one first-admin claim when setup requests arrive at the same time", async () => {
    const concurrentApp = await makeApp({ env: { INITIAL_ADMIN_SETUP_TOKEN: setupToken } });
    try {
      const attempts = await Promise.all(
        [
          registerBody({ email: "first.race@example.org" }),
          registerBody({ email: "second.race@example.org" }),
        ].map((body) =>
          call(
            concurrentApp,
            "POST",
            "/api/auth/first-admin-setup",
            { ...body, setupToken },
            { captcha: "good-captcha-token" },
          ),
        ),
      );
      expect(attempts.map((response) => response.statusCode).sort()).toEqual([200, 410]);

      const admins = await concurrentApp.db
        .select({ memberId: schema.memberRoles.memberId })
        .from(schema.memberRoles)
        .innerJoin(schema.roles, eq(schema.roles.id, schema.memberRoles.roleId))
        .where(eq(schema.roles.key, "super_admin"));
      expect(admins).toHaveLength(1);
      expect(await concurrentApp.db.select().from(schema.user)).toHaveLength(1);
    } finally {
      await concurrentApp.close();
    }
  });
});

describe("email verification and sign-in", () => {
  it("refuses sign-in until the email is confirmed, then allows it", async () => {
    const body = registerBody();
    await register(t, body);
    await t.settle();

    const blocked = await signIn(t, body.email, STRONG_PASSWORD);
    expect(blocked.res.statusCode).toBe(403);
    expect(blocked.res.json().error.code).toBe("email_not_verified");
    expect(blocked.res.headers["set-cookie"]).toBeUndefined();

    const link = linkIn(lastMailTo(t, body.email)!);
    const verify = await t.app.inject({ method: "GET", url: link.pathname + link.search });
    expect(verify.statusCode).toBe(302);
    expect(verify.headers.location).toBe("http://localhost:3000/login?verified=1");
    expect(link.search).toBe(`?token=${encodeURIComponent(link.searchParams.get("token")!)}`); // the link carries nothing but the token

    const ok = await signIn(t, body.email, STRONG_PASSWORD);
    expect(ok.res.statusCode).toBe(200);
    expect(ok.cookie).toBeTruthy();
  });

  it("does not return the session token or user record in the sign-in body", async () => {
    const u = await createVerifiedUser(t);
    const { res } = await signIn(t, u.email, u.password);
    expect(res.json()).toEqual({ status: "ok" });
  });

  it("ignores a callbackURL on the verification link", async () => {
    const body = registerBody();
    await register(t, body);
    await t.settle();
    const link = linkIn(lastMailTo(t, body.email)!);
    const token = link.searchParams.get("token")!;
    const res = await t.app.inject({
      method: "GET",
      url: `/api/auth/verify-email?token=${encodeURIComponent(token)}&callbackURL=${encodeURIComponent("https://evil.example/x")}`,
    });
    expect(String(res.headers.location)).toMatch(/^http:\/\/localhost:3000\//);
  });

  it("sends a failed verification to /login?error=CODE, never with the success flag", async () => {
    const garbage = await t.app.inject({ method: "GET", url: "/api/auth/verify-email?token=garbage" });
    expect(garbage.statusCode).toBe(302);
    expect(garbage.headers.location).toBe("http://localhost:3000/login?error=INVALID_TOKEN");

    const body = registerBody();
    await register(t, body);
    await t.settle();
    const link = linkIn(lastMailTo(t, body.email as string)!);
    await t.db.delete(schema.user).where(eq(schema.user.email, body.email as string)); // account removed before the click
    const gone = await t.app.inject({ method: "GET", url: link.pathname + link.search });
    expect(gone.headers.location).toBe("http://localhost:3000/login?error=USER_NOT_FOUND");

    expect((await t.app.inject({ method: "GET", url: "/api/auth/verify-email" })).statusCode).toBe(400); // token is required
  });

  it("makes the verification link valid for 24 hours", async () => {
    const body = registerBody();
    await register(t, body);
    await t.settle();
    const token = linkIn(lastMailTo(t, body.email)!).searchParams.get("token")!;
    const payload = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString());
    expect(payload.exp - payload.iat).toBe(24 * 60 * 60);
  });

  it("returns 400 for an empty body sent as JSON and accepts a call with no body at all", async () => {
    const empty = await t.app.inject({ method: "POST", url: "/api/auth/sign-out", headers: { origin: "http://localhost:3000", "content-type": "application/json" } });
    expect(empty.statusCode).toBe(400);
    const none = await t.app.inject({ method: "POST", url: "/api/auth/sign-out", headers: { origin: "http://localhost:3000" } });
    expect(none.statusCode).toBe(200);
  });

  it("treats email case and surrounding spaces the same at sign-in", async () => {
    const u = await createVerifiedUser(t);
    const { res } = await signIn(t, `  ${u.email.toUpperCase()} `, u.password);
    expect(res.statusCode).toBe(200);
  });
});

describe("session cookie", () => {
  it("is httpOnly, SameSite=Lax, host-only (no Domain) and lasts 7 days (development naming)", async () => {
    const u = await createVerifiedUser(t);
    const { res } = await signIn(t, u.email, u.password);
    const line = (res.headers["set-cookie"] as string[]).find((c) => c.startsWith("mssn_session="))!;
    expect(line).toMatch(/HttpOnly/i);
    expect(line).toMatch(/SameSite=Lax/i);
    expect(line).toMatch(/Path=\//i);
    expect(line).not.toMatch(/Domain=/i);
    expect(line).toMatch(/Max-Age=604800/);
  });

  it("is Secure with the __Host- prefix in production", async () => {
    const prod = await makeApp({
      env: {
        NODE_ENV: "production",
        APP_URL: "https://mssnlautech.org",
        TRUSTED_ORIGINS: "https://mssnlautech.org",
        TRUST_PROXY: "1",
        NEWSLETTER_CONFIRM_REDIRECT_URL: "https://mssnlautech.org/newsletter/confirmed",
        BACKEND_PROXY_SECRET: "test-proxy-secret-0123456789abcdef0123",
      },
    });
    try {
      const body = registerBody();
      const origin = "https://mssnlautech.org";
      await call(prod, "POST", "/api/auth/register", body, { origin, captcha: "good-captcha-token" });
      await prod.settle();
      const link = linkIn(lastMailTo(prod, body.email)!);
      expect(link.origin).toBe(origin);
      await prod.app.inject({ method: "GET", url: link.pathname + link.search, headers: proxyHeaders(prod) });
      const res = await call(prod, "POST", "/api/auth/sign-in/email", { email: body.email, password: body.password }, { origin });
      expect(res.statusCode).toBe(200);
      const line = (res.headers["set-cookie"] as string[]).find((c) => c.startsWith("__Host-mssn_session="))!;
      expect(line).toBeDefined();
      expect(line).toMatch(/; Secure/i);
      expect(line).toMatch(/HttpOnly/i);
      expect(line).toMatch(/SameSite=Lax/i);
      expect(line).toMatch(/Path=\//i);
      expect(line).not.toMatch(/Domain=/i);
    } finally {
      await prod.close();
    }
  });
});

describe("/api/me", () => {
  it("requires a session", async () => {
    const res = await call(t, "GET", "/api/me");
    expect(res.statusCode).toBe(401);
  });

  it("returns only the profile, the caller's own email, roles and verification status", async () => {
    const u = await createSignedInUser(t);
    const res = await call(t, "GET", "/api/me", undefined, { cookie: u.cookie });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(Object.keys(body).sort()).toEqual(["email", "profile", "roles", "verificationStatus"]);
    expect(body.email).toBe(u.email);
    expect(body.verificationStatus).toBe("unverified");
    expect(body.roles).toEqual([]);
    expect(body.profile.matricNumber).toBe(u.body.matricNumber);
    // No internal ids or auth internals.
    expect(Object.keys(body.profile).sort()).toEqual(["department", "faculty", "fullName", "gender", "level", "matricNumber", "residentialArea"]);
  });
});

describe("sessions and passwords", () => {
  it("changing the password signs out every other session and keeps the current one", async () => {
    const u = await createVerifiedUser(t);
    const a = await signIn(t, u.email, u.password);
    const b = await signIn(t, u.email, u.password);
    expect((await call(t, "GET", "/api/me", undefined, { cookie: b.cookie! })).statusCode).toBe(200);

    const next = "a-brand-new-passphrase-42";
    const change = await call(t, "POST", "/api/auth/change-password", { currentPassword: u.password, newPassword: next }, { cookie: a.cookie! });
    expect(change.statusCode).toBe(200);
    const fresh = sessionCookie(change);

    expect((await call(t, "GET", "/api/me", undefined, { cookie: b.cookie! })).statusCode).toBe(401);
    expect((await call(t, "GET", "/api/me", undefined, { cookie: fresh ?? a.cookie! })).statusCode).toBe(200);
    expect((await signIn(t, u.email, u.password)).res.statusCode).toBe(401); // old password no longer works
    expect((await signIn(t, u.email, next)).res.statusCode).toBe(200);
  });

  it("a wrong current password is refused and the password change reuse is refused", async () => {
    const u = await createSignedInUser(t);
    const wrong = await call(t, "POST", "/api/auth/change-password", { currentPassword: "not-my-password-1", newPassword: "another-good-passphrase-7" }, { cookie: u.cookie });
    expect(wrong.statusCode).toBe(400);
    const same = await call(t, "POST", "/api/auth/change-password", { currentPassword: u.password, newPassword: u.password }, { cookie: u.cookie });
    expect(same.statusCode).toBe(400);
  });

  it("resetting the password uses a single-use 1 hour token and signs out all sessions", async () => {
    const u = await createVerifiedUser(t);
    const s = await signIn(t, u.email, u.password);
    expect((await call(t, "GET", "/api/me", undefined, { cookie: s.cookie! })).statusCode).toBe(200);

    const req = await call(t, "POST", "/api/auth/request-password-reset", { email: u.email }, { captcha: "good-captcha-token" });
    expect(req.statusCode).toBe(200);
    await t.settle();
    const mail = [...t.sent].reverse().find((m) => m.to === u.email && /reset/i.test(m.subject))!;
    const token = linkIn(mail).searchParams.get("token")!;
    expect(linkIn(mail).pathname).toBe("/reset-password");

    // Expiry is one hour from now (stored hashed, so check the row's expiry only).
    const rows = await t.db.select().from(schema.verification);
    const soon = rows.filter((r) => r.identifier.length > 0).map((r) => r.expiresAt.getTime() - Date.now());
    expect(soon.some((ms) => ms > 59 * 60_000 && ms <= 60 * 60_000)).toBe(true);
    expect(rows.every((r) => !r.identifier.includes(token))).toBe(true); // token is not stored in the clear

    const newPassword = "reset-passphrase-for-test-3";
    const done = await call(t, "POST", "/api/auth/reset-password", { token, newPassword });
    expect(done.statusCode).toBe(200);
    const again = await call(t, "POST", "/api/auth/reset-password", { token, newPassword: "yet-another-passphrase-5" });
    expect(again.statusCode).toBe(400);
    expect(again.json().error.code).toBe("invalid_token");

    expect((await call(t, "GET", "/api/me", undefined, { cookie: s.cookie! })).statusCode).toBe(401);
    expect((await signIn(t, u.email, newPassword)).res.statusCode).toBe(200);
  });

  it("rejects a weak password on reset", async () => {
    const u = await createVerifiedUser(t);
    await call(t, "POST", "/api/auth/request-password-reset", { email: u.email }, { captcha: "good-captcha-token" });
    await t.settle();
    const mail = [...t.sent].reverse().find((m) => m.to === u.email && /reset/i.test(m.subject))!;
    const token = linkIn(mail).searchParams.get("token")!;
    const res = await call(t, "POST", "/api/auth/reset-password", { token, newPassword: "password123" });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("validation_error");
  });

  it("lists sessions without tokens, revokes one by id, and signs out everywhere", async () => {
    const u = await createVerifiedUser(t);
    const a = await signIn(t, u.email, u.password);
    const b = await signIn(t, u.email, u.password);

    const list = await call(t, "GET", "/api/auth/sessions", undefined, { cookie: a.cookie! });
    expect(list.statusCode).toBe(200);
    const { sessions } = list.json();
    expect(sessions).toHaveLength(2);
    expect(JSON.stringify(sessions)).not.toMatch(/token/i);
    expect(sessions.filter((s: { current: boolean }) => s.current)).toHaveLength(1);

    const other = sessions.find((s: { current: boolean }) => !s.current);
    const revoke = await call(t, "DELETE", `/api/auth/sessions/${other.id}`, undefined, { cookie: a.cookie! });
    expect(revoke.statusCode).toBe(200);
    expect((await call(t, "GET", "/api/me", undefined, { cookie: b.cookie! })).statusCode).toBe(401);
    expect((await call(t, "DELETE", `/api/auth/sessions/${other.id}`, undefined, { cookie: a.cookie! })).statusCode).toBe(404);

    const c = await signIn(t, u.email, u.password);
    const all = await call(t, "POST", "/api/auth/sign-out-all", {}, { cookie: a.cookie! });
    expect(all.statusCode).toBe(200);
    expect(all.json().revoked).toBe(2);
    expect((await call(t, "GET", "/api/me", undefined, { cookie: a.cookie! })).statusCode).toBe(401);
    expect((await call(t, "GET", "/api/me", undefined, { cookie: c.cookie! })).statusCode).toBe(401);
  });

  it("will not revoke another member's session", async () => {
    const me = await createSignedInUser(t);
    const other = await createSignedInUser(t);
    const list = await call(t, "GET", "/api/auth/sessions", undefined, { cookie: other.cookie });
    const theirId = list.json().sessions[0].id;
    const res = await call(t, "DELETE", `/api/auth/sessions/${theirId}`, undefined, { cookie: me.cookie });
    expect(res.statusCode).toBe(404);
    expect((await call(t, "GET", "/api/me", undefined, { cookie: other.cookie })).statusCode).toBe(200);
  });
});

describe("audit trail", () => {
  it("records sign-in success and failure, password change and session revocation without raw IPs or emails", async () => {
    const u = await createVerifiedUser(t);
    const ip = "203.0.113.77";
    const bad = await signIn(t, u.email, "wrong-password-123", { ip });
    expect(bad.res.statusCode).toBe(401);
    const good = await signIn(t, u.email, u.password, { ip });
    await call(t, "POST", "/api/auth/change-password", { currentPassword: u.password, newPassword: "an-even-better-passphrase-8" }, { cookie: good.cookie!, ip });
    await call(t, "POST", "/api/auth/sign-out-all", {}, { cookie: good.cookie!, ip });
    await t.settle();

    const rows = await t.db.select().from(schema.auditLog);
    const actions = rows.map((r) => r.action);
    expect(actions).toEqual(expect.arrayContaining(["auth.sign_in", "auth.sign_in_failed", "auth.password_changed", "auth.sessions_revoked_all"]));
    for (const r of rows) {
      const text = JSON.stringify(r);
      expect(text).not.toContain(ip);
      expect(text).not.toContain(u.email);
      if (r.ipHash) expect(r.ipHash).toMatch(/^[0-9a-f]{64}$/);
    }
  });
});
