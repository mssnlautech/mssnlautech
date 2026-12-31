import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AdminCreateError, grantSuperAdmin } from "../src/admin/grant-super-admin";
import { seedDatabase } from "../src/db/seed-data";
import { ROLE_KEYS } from "../src/routes/admin";
import { call, createSignedInUser, createVerifiedUser, giveRole, makeApp, register, registerBody, schema, signIn, type TestApp } from "./helpers";

let t: TestApp;
beforeAll(async () => {
  t = await makeApp();
});
afterAll(async () => {
  await t.close();
});

const matric = (u: { body: Record<string, unknown> }) => u.body.matricNumber as string;
const me = async (cookie: string) => (await call(t, "GET", "/api/me", undefined, { cookie })).json();
const auditFor = async (action: string) => (await t.db.select().from(schema.auditLog)).filter((r) => r.action === action);

async function makeAdmin() {
  const admin = await createSignedInUser(t);
  await giveRole(t.db, matric(admin), "super_admin");
  return admin;
}

describe("roles: requireAuth and requireRole", () => {
  it("lets in only callers that hold the role", async () => {
    const admin = await makeAdmin();
    const welfare = await createSignedInUser(t);
    await giveRole(t.db, matric(welfare), "welfare");
    const plain = await createSignedInUser(t);
    const target = await createVerifiedUser(t);
    const url = `/api/admin/members/${matric(target)}/roles/welfare`;

    expect((await call(t, "PUT", url, {})).statusCode).toBe(401); // not signed in
    expect((await call(t, "PUT", url, {}, { cookie: plain.cookie })).statusCode).toBe(403); // no role
    expect((await call(t, "PUT", url, {}, { cookie: welfare.cookie })).statusCode).toBe(403); // wrong role
    expect((await call(t, "PUT", url, {}, { cookie: admin.cookie })).statusCode).toBe(200); // right role
  });

  it("reports a member's roles on /api/me and starts everyone with none", async () => {
    const admin = await makeAdmin();
    expect((await me(admin.cookie)).roles).toEqual(["super_admin"]);
    const plain = await createSignedInUser(t);
    expect((await me(plain.cookie)).roles).toEqual([]);
  });
});

describe("granting and revoking roles", () => {
  it("is for super admins only, and every change is written to the audit log", async () => {
    const admin = await makeAdmin();
    const target = await createSignedInUser(t);
    const url = `/api/admin/members/${matric(target)}/roles/dawrah_organizer`;

    const granted = await call(t, "PUT", url, {}, { cookie: admin.cookie });
    expect(granted.statusCode).toBe(200);
    expect((await me(target.cookie)).roles).toEqual(["dawrah_organizer"]);
    expect((await call(t, "GET", "/api/admin/dawrah", undefined, { cookie: target.cookie })).statusCode).toBe(200);
    expect((await call(t, "GET", "/api/admin/members?status=all", undefined, { cookie: target.cookie })).statusCode).toBe(403);

    // A Dawrah organizer cannot hand out roles.
    const other = await createVerifiedUser(t);
    const denied = await call(t, "PUT", `/api/admin/members/${matric(other)}/roles/welfare`, {}, { cookie: target.cookie });
    expect(denied.statusCode).toBe(403);

    const revoked = await call(t, "DELETE", url, undefined, { cookie: admin.cookie });
    expect(revoked.statusCode).toBe(200);
    expect((await me(target.cookie)).roles).toEqual([]);

    const grants = await auditFor("role.granted");
    const revokes = await auditFor("role.revoked");
    const adminMember = (await me(admin.cookie)).profile.matricNumber;
    const [adminRow] = await t.db.select({ id: schema.members.id }).from(schema.members).where(eq(schema.members.matricNumber, adminMember));
    expect(grants.some((r) => r.actorMemberId === adminRow!.id && (r.detail as { role: string }).role === "dawrah_organizer")).toBe(true);
    expect(revokes.some((r) => r.actorMemberId === adminRow!.id && (r.detail as { role: string }).role === "dawrah_organizer")).toBe(true);
  });

  it("lets a super admin grant and remove the Golden Ink editor role", async () => {
    const admin = await makeAdmin();
    const editor = await createSignedInUser(t);
    const url = `/api/admin/members/${matric(editor)}/roles/golden_ink_editor`;

    expect((await call(t, "PUT", url, {}, { cookie: editor.cookie })).statusCode).toBe(403);
    expect((await call(t, "PUT", url, {}, { cookie: admin.cookie })).statusCode).toBe(200);
    expect((await me(editor.cookie)).roles).toEqual(["golden_ink_editor"]);
    expect((await call(t, "GET", "/api/admin/golden-ink/submissions", undefined, { cookie: editor.cookie })).statusCode).toBe(200);
    expect((await call(t, "GET", "/api/admin/dawrah", undefined, { cookie: editor.cookie })).statusCode).toBe(403);

    expect((await call(t, "DELETE", url, undefined, { cookie: admin.cookie })).statusCode).toBe(200);
    expect((await me(editor.cookie)).roles).toEqual([]);
    expect((await call(t, "GET", "/api/admin/golden-ink/submissions", undefined, { cookie: editor.cookie })).statusCode).toBe(403);
  });

  it("lets a super admin grant and remove the portal tester role, which opens no staff routes", async () => {
    const admin = await makeAdmin();
    const tester = await createSignedInUser(t);
    const url = `/api/admin/members/${matric(tester)}/roles/portal_tester`;

    expect((await call(t, "PUT", url, {}, { cookie: tester.cookie })).statusCode).toBe(403);
    expect((await call(t, "PUT", url, {}, { cookie: admin.cookie })).statusCode).toBe(200);
    // The frontend opens the portal preview on this role; here it unlocks nothing, not even self-verification.
    expect((await me(tester.cookie)).roles).toEqual(["portal_tester"]);
    expect((await call(t, "GET", "/api/admin/members?status=all", undefined, { cookie: tester.cookie })).statusCode).toBe(403);
    const verify = await call(t, "PUT", `/api/admin/members/${matric(tester)}/verification`, { status: "verified" }, { cookie: tester.cookie });
    expect(verify.statusCode).toBe(403);

    expect((await call(t, "DELETE", url, undefined, { cookie: admin.cookie })).statusCode).toBe(200);
    expect((await me(tester.cookie)).roles).toEqual([]);
  });

  it("does not log a grant that changed nothing", async () => {
    const admin = await makeAdmin();
    const target = await createVerifiedUser(t);
    const url = `/api/admin/members/${matric(target)}/roles/welfare`;
    const before = (await auditFor("role.granted")).length;
    await call(t, "PUT", url, {}, { cookie: admin.cookie });
    await call(t, "PUT", url, {}, { cookie: admin.cookie });
    expect((await auditFor("role.granted")).length).toBe(before + 1);
  });

  it("refuses to remove the last super admin but allows it when another remains", async () => {
    const fresh = await makeApp();
    try {
      const only = await createSignedInUser(fresh);
      await giveRole(fresh.db, matric(only), "super_admin");
      const self = `/api/admin/members/${matric(only)}/roles/super_admin`;
      const res = await call(fresh, "DELETE", self, undefined, { cookie: only.cookie });
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe("last_super_admin");

      const second = await createSignedInUser(fresh);
      await call(fresh, "PUT", `/api/admin/members/${matric(second)}/roles/super_admin`, {}, { cookie: only.cookie });
      expect((await call(fresh, "DELETE", self, undefined, { cookie: second.cookie })).statusCode).toBe(200);
    } finally {
      await fresh.close();
    }
  });

  it("validates its inputs", async () => {
    const admin = await makeAdmin();
    expect((await call(t, "PUT", "/api/admin/members/2022999999/roles/welfare", {}, { cookie: admin.cookie })).statusCode).toBe(404);
    expect((await call(t, "PUT", "/api/admin/members/abc/roles/welfare", {}, { cookie: admin.cookie })).statusCode).toBe(400);
    const target = await createVerifiedUser(t);
    expect((await call(t, "PUT", `/api/admin/members/${matric(target)}/roles/emperor`, {}, { cookie: admin.cookie })).statusCode).toBe(400);
  });
});

describe("verification status", () => {
  it("starts unverified and can be changed only by an admin, with an audit entry", async () => {
    const admin = await makeAdmin();
    const welfare = await createSignedInUser(t);
    await giveRole(t.db, matric(welfare), "welfare");
    const member = await createSignedInUser(t);
    const url = `/api/admin/members/${matric(member)}/verification`;

    expect((await me(member.cookie)).verificationStatus).toBe("unverified");

    // The member cannot verify themselves; neither can a non-verifier role.
    expect((await call(t, "PUT", url, { status: "verified" }, { cookie: member.cookie })).statusCode).toBe(403);
    expect((await call(t, "PUT", url, { status: "verified" }, { cookie: welfare.cookie })).statusCode).toBe(403);
    expect((await me(member.cookie)).verificationStatus).toBe("unverified");

    const ok = await call(t, "PUT", url, { status: "verified" }, { cookie: admin.cookie });
    expect(ok.statusCode).toBe(200);
    expect((await me(member.cookie)).verificationStatus).toBe("verified");

    const rows = await auditFor("member.verification_changed");
    expect(rows.some((r) => { const d = r.detail as { from?: string; to?: string }; return d.from === "unverified" && d.to === "verified"; })).toBe(true);

    // Same status again changes nothing and is not logged twice.
    const count = (await auditFor("member.verification_changed")).length;
    await call(t, "PUT", url, { status: "verified" }, { cookie: admin.cookie });
    expect((await auditFor("member.verification_changed")).length).toBe(count);

    expect((await call(t, "PUT", url, { status: "verified-ish" }, { cookie: admin.cookie })).statusCode).toBe(400);
  });

  it("cannot be set through registration or any member endpoint", async () => {
    const res = await register(t, registerBody({ verificationStatus: "verified" }));
    expect(res.statusCode).toBe(200);
    const body = registerBody({ verificationStatus: "verified" });
    await register(t, body);
    const [m] = await t.db.select().from(schema.members).where(eq(schema.members.matricNumber, body.matricNumber));
    expect(m!.verificationStatus).toBe("unverified");
  });
});

describe("member lookup and the admin list", () => {
  it("lists the verification queue for super admins only, oldest first, searchable", async () => {
    const admin = await makeAdmin();
    const welfare = await createSignedInUser(t);
    await giveRole(t.db, matric(welfare), "welfare");
    const first = await createVerifiedUser(t, { fullName: "Queue Zainab First" });
    const second = await createVerifiedUser(t, { fullName: "Queue Zainab Second" });

    expect((await call(t, "GET", "/api/admin/members", undefined, { cookie: welfare.cookie })).statusCode).toBe(403);

    const res = await call(t, "GET", "/api/admin/members?q=queue%20zainab", undefined, { cookie: admin.cookie });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.members.map((m: { matricNumber: string }) => m.matricNumber)).toEqual([matric(first), matric(second)]);
    expect(body.count).toBe(2);
    expect(body.members[0]).toMatchObject({ fullName: "Queue Zainab First", email: first.email, verificationStatus: "unverified", roles: [] });
    expect(body.members[0]).not.toHaveProperty("id");

    const byMatric = (await call(t, "GET", `/api/admin/members?q=${matric(second)}`, undefined, { cookie: admin.cookie })).json();
    expect(byMatric.members.map((m: { fullName: string }) => m.fullName)).toEqual(["Queue Zainab Second"]);

    const byEmail = (await call(t, "GET", `/api/admin/members?q=${encodeURIComponent(first.email)}&status=all`, undefined, { cookie: admin.cookie })).json();
    expect(byEmail.members.map((m: { email: string }) => m.email)).toEqual([first.email]);

    // A wildcard typed into the search is matched literally.
    expect((await call(t, "GET", "/api/admin/members?q=%25&status=all", undefined, { cookie: admin.cookie })).json().count).toBe(0);

    await call(t, "PUT", `/api/admin/members/${matric(first)}/verification`, { status: "verified" }, { cookie: admin.cookie });
    const queue = (await call(t, "GET", "/api/admin/members?q=queue%20zainab", undefined, { cookie: admin.cookie })).json();
    expect(queue.members.map((m: { fullName: string }) => m.fullName)).toEqual(["Queue Zainab Second"]);
    const verified = (await call(t, "GET", "/api/admin/members?q=queue%20zainab&status=verified", undefined, { cookie: admin.cookie })).json();
    expect(verified.members.map((m: { fullName: string }) => m.fullName)).toEqual(["Queue Zainab First"]);
  });

  it("finds one member by matric number, with their roles", async () => {
    const admin = await makeAdmin();
    const target = await createVerifiedUser(t);
    await giveRole(t.db, matric(target), "pro");
    const res = await call(t, "GET", `/api/admin/members/${matric(target)}`, undefined, { cookie: admin.cookie });
    expect(res.statusCode).toBe(200);
    expect(res.json().member).toMatchObject({ matricNumber: matric(target), roles: ["pro"] });
    expect((await call(t, "GET", "/api/admin/members/2099999999", undefined, { cookie: admin.cookie })).statusCode).toBe(404);
    expect((await call(t, "GET", "/api/admin/members/abc", undefined, { cookie: admin.cookie })).statusCode).toBe(400);
  });

  it("lists everyone holding a role, with their roles and last sign-in", async () => {
    const admin = await makeAdmin();
    const pro = await createSignedInUser(t);
    await giveRole(t.db, matric(pro), "pro");
    await giveRole(t.db, matric(pro), "general_secretary");
    const plain = await createSignedInUser(t);

    expect((await call(t, "GET", "/api/admin/admins", undefined, { cookie: pro.cookie })).statusCode).toBe(403);
    const { admins } = (await call(t, "GET", "/api/admin/admins", undefined, { cookie: admin.cookie })).json();
    const found = admins.find((a: { matricNumber: string }) => a.matricNumber === matric(pro));
    expect(found).toMatchObject({ roles: ["pro", "general_secretary"] });
    expect(typeof found.adminSince).toBe("string");
    expect(typeof found.lastSignInAt).toBe("string");
    expect(admins.some((a: { matricNumber: string }) => a.matricNumber === matric(plain))).toBe(false);
  });
});

describe("admin:create (one-off script logic)", () => {
  it("promotes a confirmed member, is repeatable, and writes an audit entry with no actor", async () => {
    const u = await createVerifiedUser(t);
    const first = await grantSuperAdmin(t.db, t.env.AUDIT_HMAC_SECRET, u.email.toUpperCase());
    expect(first.changed).toBe(true);
    expect((await grantSuperAdmin(t.db, t.env.AUDIT_HMAC_SECRET, u.email)).changed).toBe(false);

    const rows = (await auditFor("role.granted")).filter((r) => r.targetId === first.memberId);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.actorMemberId).toBeNull();
    expect(rows[0]!.detail).toEqual({ role: "super_admin", via: "cli" });

    const signedIn = await signIn(t, u.email, u.password);
    expect((await me(signedIn.cookie!)).roles).toEqual(["super_admin"]);
  });

  it("refuses unknown and unconfirmed accounts without repeating the address", async () => {
    await expect(grantSuperAdmin(t.db, t.env.AUDIT_HMAC_SECRET, "nobody-registered@example.com")).rejects.toBeInstanceOf(AdminCreateError);
    const body = registerBody();
    await register(t, body); // never confirmed
    const err = await grantSuperAdmin(t.db, t.env.AUDIT_HMAC_SECRET, body.email as string).catch((e: Error) => e);
    expect(err).toBeInstanceOf(AdminCreateError);
    expect((err as Error).message).not.toContain(body.email as string);
  });

  it("has no HTTP route", async () => {
    const res = await call(t, "POST", "/api/admin/create", { email: "x@example.com" });
    expect(res.statusCode).toBe(404);
  });
});

describe("database guarantees", () => {
  it("makes audit_log append-only (update, delete and truncate all fail)", async () => {
    await t.db.insert(schema.auditLog).values({ action: "test.row" });
    await expect(t.db.update(schema.auditLog).set({ action: "tampered" })).rejects.toThrow();
    await expect(t.db.delete(schema.auditLog)).rejects.toThrow();
    const { sql } = await import("drizzle-orm");
    await expect(t.db.execute(sql`truncate table audit_log`)).rejects.toThrow();
  });

  it("will not store a member without an auth user, or a non-lowercase email", async () => {
    await expect(
      t.db.insert(schema.members).values({
        userId: "no-such-user",
        fullName: "Ghost Member",
        matricNumber: "2022999001",
        faculty: "Pure and Applied Sciences",
        department: "Physics",
        level: "100",
        gender: "male",
        residentialArea: "Other",
      }),
    ).rejects.toThrow();
    await expect(t.db.insert(schema.user).values({ id: "x1", name: "X", email: "Upper@Example.com" })).rejects.toThrow();
  });

  it("serves the audit log to super admins, without members' own activity or IP hashes", async () => {
    // Its own app: the shared one is close to its per-IP sign-up limit by now.
    const own = await makeApp();
    try {
      const admin = await createSignedInUser(own);
      await giveRole(own.db, matric(admin), "super_admin");
      const finance = await createSignedInUser(own);
      await giveRole(own.db, matric(finance), "financial_secretary");
      const plain = await createSignedInUser(own);
      const event = { action: "Exported dues ledger", target: "2026/2027 (3 rows)" };

      expect((await call(own, "POST", "/api/admin/audit", event)).statusCode).toBe(401);
      expect((await call(own, "POST", "/api/admin/audit", event, { cookie: plain.cookie })).statusCode).toBe(403);
      expect((await call(own, "POST", "/api/admin/audit", { action: "x" }, { cookie: finance.cookie })).statusCode).toBe(400);
      expect((await call(own, "POST", "/api/admin/audit", event, { cookie: finance.cookie })).statusCode).toBe(201);

      // Recording is for every staff role; reading is not.
      expect((await call(own, "GET", "/api/admin/audit", undefined, { cookie: finance.cookie })).statusCode).toBe(403);
      const res = await call(own, "GET", "/api/admin/audit?limit=100", undefined, { cookie: admin.cookie });
      expect(res.statusCode).toBe(200);
      expect(res.body).not.toContain("ipHash");
      const { entries } = res.json();
      expect(entries[0]).toMatchObject({ action: "dashboard.event", detail: event, actor: { matricNumber: matric(finance), roles: ["financial_secretary"] } });
      expect(entries.some((e: { action: string }) => e.action.startsWith("auth."))).toBe(false);

      const all = (await call(own, "GET", "/api/admin/audit?scope=all&limit=100", undefined, { cookie: admin.cookie })).json();
      expect(all.entries.some((e: { action: string }) => e.action.startsWith("auth."))).toBe(true);

      const byRole = (await call(own, "GET", "/api/admin/audit?role=financial_secretary", undefined, { cookie: admin.cookie })).json();
      expect(byRole.count).toBe(1);
      const byText = (await call(own, "GET", "/api/admin/audit?q=dues%20ledger", undefined, { cookie: admin.cookie })).json();
      expect(byText.count).toBe(1);
      expect((await call(own, "GET", "/api/admin/audit?to=2020-01-01", undefined, { cookie: admin.cookie })).json().count).toBe(0);
    } finally {
      await own.close();
    }
  });

  it("seeds every role in ROLE_KEYS in the migrations", async () => {
    const keys = (await t.db.select({ key: schema.roles.key }).from(schema.roles)).map((r) => r.key).sort();
    expect(keys).toEqual([...ROLE_KEYS].sort());
  });

  it("dev seed data loads cleanly and can be loaded twice", async () => {
    const fresh = await makeApp();
    try {
      await seedDatabase(fresh.db);
      await seedDatabase(fresh.db);
      const people = await fresh.db.select().from(schema.members);
      expect(people.map((p) => p.matricNumber)).toEqual(expect.arrayContaining(["2022000001", "2021000002"]));
    } finally {
      await fresh.close();
    }
  });
});
