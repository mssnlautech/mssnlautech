import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { memberKey } from "../src/domain/counseling";
import { call, createSignedInUser, createVerifiedMember, giveRole, makeApp, schema, type TestApp } from "./helpers";

// Emergency assistance and counseling (admin brief §7.2, §7.3).

let t: TestApp;
beforeAll(async () => {
  t = await makeApp();
});
afterAll(async () => {
  await t.close();
});

const matric = (u: { body: Record<string, unknown> }) => u.body.matricNumber as string;
const auditFor = async (action: string) => (await t.db.select().from(schema.auditLog)).filter((r) => r.action === action);

async function staffWith(role: string) {
  const s = await createSignedInUser(t);
  await giveRole(t.db, matric(s), role);
  return s;
}

describe("emergency requests", () => {
  const body = { type: "medical", details: "Admitted at the health centre and need help with the drug bill.", amountNaira: 12000, phone: "0803 123 4567" };

  it("lets a verified member ask once at a time, and only them", async () => {
    const unverified = await createSignedInUser(t);
    const denied = await call(t, "POST", "/api/emergency/requests", body, { cookie: unverified.cookie });
    expect(denied.statusCode).toBe(403);
    expect(denied.json().error.code).toBe("member_not_verified");

    const u = await createVerifiedMember(t);
    const res = await call(t, "POST", "/api/emergency/requests", body, { cookie: u.cookie });
    expect(res.statusCode).toBe(201);
    expect(res.json().request).toMatchObject({ type: "medical", amountRequestedNaira: 12000, status: "pending" });
    expect(res.json().request.reference).toMatch(/^EMG-[0-9A-F]{10}$/);
    // The member's own view never echoes the phone number.
    expect(res.json().request.phone).toBeUndefined();

    const second = await call(t, "POST", "/api/emergency/requests", body, { cookie: u.cookie });
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe("request_open");

    // Someone else's list is their own.
    const other = await createVerifiedMember(t);
    expect((await call(t, "GET", "/api/emergency/requests", undefined, { cookie: other.cookie })).json().requests).toEqual([]);
  });

  it("validates the request", async () => {
    const u = await createVerifiedMember(t);
    for (const bad of [
      { ...body, type: "lottery" },
      { ...body, details: "too short" },
      { ...body, amountNaira: 0 },
      { ...body, amountNaira: 1.5 },
      { ...body, amountNaira: 2_000_000 },
      { ...body, phone: "12345" },
    ]) {
      expect((await call(t, "POST", "/api/emergency/requests", bad, { cookie: u.cookie })).statusCode).toBe(400);
    }
    // The amount is optional.
    const { amountNaira: _, ...noAmount } = body;
    const ok = await call(t, "POST", "/api/emergency/requests", noAmount, { cookie: u.cookie });
    expect(ok.statusCode).toBe(201);
    expect(ok.json().request.amountRequestedNaira).toBeNull();
  });

  it("lets Welfare decide once, tells the member without details, and audits without content", async () => {
    const welfare = await staffWith("welfare");
    const pro = await staffWith("pro");
    const u = await createVerifiedMember(t, { department: "Nursing Science" });
    const { reference } = (await call(t, "POST", "/api/emergency/requests", body, { cookie: u.cookie })).json().request;
    const url = `/api/admin/emergency/requests/${reference.toLowerCase()}`;

    // Neither members nor other offices see the queue.
    for (const who of [u, pro]) {
      expect((await call(t, "GET", "/api/admin/emergency/requests", undefined, { cookie: who.cookie })).statusCode).toBe(403);
      expect((await call(t, "PATCH", url, { status: "declined", note: "Not covered by the fund." }, { cookie: who.cookie })).statusCode).toBe(403);
    }

    const queue = (await call(t, "GET", "/api/admin/emergency/requests", undefined, { cookie: welfare.cookie })).json();
    expect(queue.requests.find((r: { reference: string }) => r.reference === reference)).toMatchObject({
      phone: "+2348031234567",
      member: { matricNumber: matric(u), department: "Nursing Science" },
    });
    expect(Object.keys(queue.counts).sort()).toEqual(["approved", "declined", "pending"]);

    // A note is required, and an amount only goes with an approval.
    expect((await call(t, "PATCH", url, { status: "approved" }, { cookie: welfare.cookie })).statusCode).toBe(400);
    const note = "We'll cover the drug bill directly with the health centre.";
    const approved = await call(t, "PATCH", url, { status: "approved", note, amountApprovedNaira: 10000 }, { cookie: welfare.cookie });
    expect(approved.statusCode).toBe(200);
    expect(approved.json().request).toMatchObject({ status: "approved", decision: { note, amountApprovedNaira: 10000, by: welfare.body.fullName } });

    // Final.
    const again = await call(t, "PATCH", url, { status: "declined", note: "Changed our minds about it." }, { cookie: welfare.cookie });
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe("already_decided");

    // The member sees the decision, but not who made it.
    const mine = (await call(t, "GET", "/api/emergency/requests", undefined, { cookie: u.cookie })).json().requests[0];
    expect(mine).toMatchObject({ reference, status: "approved", decision: { note, amountApprovedNaira: 10000 } });
    expect(mine.decision.by).toBeUndefined();

    await t.settle();
    const mail = [...t.sent].reverse().find((m) => m.to === u.email);
    expect(mail?.subject).toContain(reference);
    expect(mail?.text).not.toContain("drug bill");
    expect(mail?.text).not.toContain("10000");

    const rows = await auditFor("emergency.request_decided");
    expect(rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(rows)).not.toContain("drug bill");

    // With the first one decided, the member may ask again.
    expect((await call(t, "POST", "/api/emergency/requests", body, { cookie: u.cookie })).statusCode).toBe(201);
  });

  it("gives Welfare one request by reference and filters by status", async () => {
    const welfare = await staffWith("welfare");
    const u = await createVerifiedMember(t);
    const { reference } = (await call(t, "POST", "/api/emergency/requests", body, { cookie: u.cookie })).json().request;
    await call(t, "PATCH", `/api/admin/emergency/requests/${reference}`, { status: "declined", note: "Referred to the department's scheme." }, { cookie: welfare.cookie });

    const one = await call(t, "GET", `/api/admin/emergency/requests/${reference}`, undefined, { cookie: welfare.cookie });
    expect(one.json().request).toMatchObject({ reference, status: "declined", decision: { amountApprovedNaira: null } });
    expect((await call(t, "GET", "/api/admin/emergency/requests/EMG-0000000000", undefined, { cookie: welfare.cookie })).statusCode).toBe(404);
    expect((await call(t, "GET", "/api/admin/emergency/requests/HR-0000000000", undefined, { cookie: welfare.cookie })).statusCode).toBe(400);

    const has = async (status: string) =>
      (await call(t, "GET", `/api/admin/emergency/requests?status=${status}`, undefined, { cookie: welfare.cookie }))
        .json()
        .requests.some((r: { reference: string }) => r.reference === reference);
    expect(await has("pending")).toBe(false);
    expect(await has("decided")).toBe(true);
    expect(await has("declined")).toBe(true);
    expect(await has("all")).toBe(true);
  });
});

describe("counseling", () => {
  const start = { topic: "academic_stress", counselorPreference: "sister", message: "I failed two courses and I can't concentrate on anything." };

  it("never stores or shows who asked", async () => {
    const welfare = await staffWith("welfare");
    const u = await createVerifiedMember(t);
    const res = await call(t, "POST", "/api/counseling/threads", start, { cookie: u.cookie });
    expect(res.statusCode).toBe(201);
    const { reference } = res.json().thread;
    expect(reference).toMatch(/^CNS-[0-9A-F]{10}$/);

    // Not in the database...
    const [member] = await t.db.select().from(schema.members).where(eq(schema.members.matricNumber, matric(u)));
    const threadRows = await t.db.select().from(schema.counselingThreads);
    const messageRows = await t.db.select().from(schema.counselingMessages);
    const stored = JSON.stringify([threadRows, messageRows]);
    for (const identifying of [member!.id, matric(u), u.email, u.body.fullName as string]) expect(stored).not.toContain(identifying);
    expect(threadRows.find((r) => r.reference === reference)?.memberKey).toBe(memberKey(t.env.AUDIT_HMAC_SECRET, member!.id));

    // ...not to Welfare...
    const thread = (await call(t, "GET", `/api/admin/counseling/threads/${reference}`, undefined, { cookie: welfare.cookie })).json().thread;
    expect(JSON.stringify(thread)).not.toContain(matric(u));
    expect(thread).toMatchObject({ topic: "academic_stress", counselorPreference: "sister", status: "open", counselorId: null });
    expect(thread.messages).toEqual([expect.objectContaining({ from: "member", text: start.message })]);

    // ...and not in the audit log.
    expect(JSON.stringify(await t.db.select().from(schema.auditLog))).not.toContain(reference);
  });

  it("keeps each member's threads to themselves", async () => {
    const a = await createVerifiedMember(t);
    const b = await createVerifiedMember(t);
    const { reference } = (await call(t, "POST", "/api/counseling/threads", start, { cookie: a.cookie })).json().thread;
    expect((await call(t, "GET", `/api/counseling/threads/${reference}`, undefined, { cookie: a.cookie })).statusCode).toBe(200);
    expect((await call(t, "GET", `/api/counseling/threads/${reference}`, undefined, { cookie: b.cookie })).statusCode).toBe(404);
    expect((await call(t, "POST", `/api/counseling/threads/${reference}/messages`, { text: "hello" }, { cookie: b.cookie })).statusCode).toBe(404);
    expect((await call(t, "GET", "/api/counseling/threads", undefined, { cookie: b.cookie })).json().threads).toEqual([]);
    expect((await call(t, "GET", "/api/admin/counseling/threads", undefined, { cookie: a.cookie })).statusCode).toBe(403);
  });

  it("needs a verified member, validates, and caps open threads", async () => {
    const unverified = await createSignedInUser(t);
    expect((await call(t, "POST", "/api/counseling/threads", start, { cookie: unverified.cookie })).statusCode).toBe(403);

    const u = await createVerifiedMember(t);
    for (const bad of [{ ...start, topic: "gossip" }, { ...start, message: "help" }, { ...start, counselorPreference: "anyone" }]) {
      expect((await call(t, "POST", "/api/counseling/threads", bad, { cookie: u.cookie })).statusCode).toBe(400);
    }
    const { counselorPreference: _, ...noPreference } = start;
    for (let i = 0; i < 3; i++) expect((await call(t, "POST", "/api/counseling/threads", noPreference, { cookie: u.cookie })).statusCode).toBe(201);
    const fourth = await call(t, "POST", "/api/counseling/threads", start, { cookie: u.cookie });
    expect(fourth.statusCode).toBe(409);
    expect(fourth.json().error.code).toBe("too_many_open_threads");
  });

  it("lets Welfare manage counselors, route, reply, close and reopen, auditing by id only", async () => {
    const welfare = await staffWith("welfare");
    const pro = await staffWith("pro");
    const u = await createVerifiedMember(t);
    const { reference } = (await call(t, "POST", "/api/counseling/threads", start, { cookie: u.cookie })).json().thread;
    const url = `/api/admin/counseling/threads/${reference}`;

    // Counselors.
    expect((await call(t, "POST", "/api/admin/counselors", { name: "Dr Hafsat" }, { cookie: pro.cookie })).statusCode).toBe(403);
    const made = await call(t, "POST", "/api/admin/counselors", { name: "Dr Hafsat Oyelade", focus: "Mental health" }, { cookie: welfare.cookie });
    expect(made.statusCode).toBe(201);
    const counselor = made.json().counselor;
    expect(counselor).toMatchObject({ name: "Dr Hafsat Oyelade", focus: "Mental health", available: true });
    const away = (await call(t, "POST", "/api/admin/counselors", { name: "Mallam Ishaq Raji", available: false }, { cookie: welfare.cookie })).json().counselor;
    const list = (await call(t, "GET", "/api/admin/counselors", undefined, { cookie: welfare.cookie })).json().counselors;
    expect(list.map((c: { id: string }) => c.id)).toEqual(expect.arrayContaining([counselor.id, away.id]));
    expect((await call(t, "PATCH", `/api/admin/counselors/${away.id}`, {}, { cookie: welfare.cookie })).statusCode).toBe(400);

    // Routing.
    expect((await call(t, "PATCH", url, { counselorId: away.id }, { cookie: welfare.cookie })).json().error.code).toBe("counselor_unavailable");
    expect((await call(t, "PATCH", url, { counselorId: "00000000-0000-4000-8000-000000000000" }, { cookie: welfare.cookie })).statusCode).toBe(400);
    expect((await call(t, "PATCH", url, { counselorId: counselor.id }, { cookie: pro.cookie })).statusCode).toBe(403);
    const routed = await call(t, "PATCH", url, { counselorId: counselor.id }, { cookie: welfare.cookie });
    expect(routed.json().thread.counselorId).toBe(counselor.id);
    // A counselor who stops taking threads keeps the ones already routed.
    await call(t, "PATCH", `/api/admin/counselors/${counselor.id}`, { available: false }, { cookie: welfare.cookie });
    expect((await call(t, "PATCH", url, { counselorId: counselor.id }, { cookie: welfare.cookie })).statusCode).toBe(200);

    // Reply: the member sees it from the Directorate, Welfare sees which colleague posted it.
    const replyText = "Assalamu alaikum. Sister Hafsat will guide you; here are some first steps.";
    expect((await call(t, "POST", `${url}/messages`, { text: "ok" }, { cookie: welfare.cookie })).statusCode).toBe(400);
    const replied = await call(t, "POST", `${url}/messages`, { text: replyText }, { cookie: welfare.cookie });
    expect(replied.statusCode).toBe(201);
    expect(replied.json().thread.status).toBe("responded");
    expect(replied.json().thread.messages.at(-1)).toMatchObject({ from: "welfare", text: replyText, by: welfare.body.fullName });
    const mine = (await call(t, "GET", `/api/counseling/threads/${reference}`, undefined, { cookie: u.cookie })).json().thread;
    expect(mine.status).toBe("responded");
    expect(mine.messages.at(-1)).toEqual({ from: "welfare", text: replyText, at: expect.any(String) });

    // Close, then reopen: back to "responded", since Welfare spoke last.
    expect((await call(t, "PATCH", url, { status: "closed" }, { cookie: welfare.cookie })).json().thread.status).toBe("closed");
    expect((await call(t, "PATCH", url, { status: "open" }, { cookie: welfare.cookie })).json().thread.status).toBe("responded");
    expect((await call(t, "PATCH", url, { status: "closed", counselorId: counselor.id }, { cookie: welfare.cookie })).statusCode).toBe(400);

    // A member writing to a closed thread opens it again.
    await call(t, "PATCH", url, { status: "closed" }, { cookie: welfare.cookie });
    const back = await call(t, "POST", `/api/counseling/threads/${reference}/messages`, { text: "Jazakumullahu khayran, one more question." }, { cookie: u.cookie });
    expect(back.statusCode).toBe(201);
    expect(back.json().thread.status).toBe("open");

    const inbox = (await call(t, "GET", "/api/admin/counseling/threads?status=all", undefined, { cookie: welfare.cookie })).json();
    expect(Object.keys(inbox.counts).sort()).toEqual(["closed", "open", "responded"]);
    const summary = inbox.threads.find((th: { reference: string }) => th.reference === reference);
    expect(summary.messages).toBeUndefined();

    // Audited by thread id, never the words.
    const audit = await t.db.select().from(schema.auditLog);
    const actions = audit.map((r) => r.action);
    for (const a of ["counseling.counselor_saved", "counseling.thread_routed", "counseling.thread_replied", "counseling.thread_status_changed"]) expect(actions).toContain(a);
    expect(JSON.stringify(audit)).not.toContain("first steps");
    expect(JSON.stringify(audit)).not.toContain("failed two courses");
    expect(await auditFor("counseling.thread_replied")).not.toHaveLength(0);
  });
});
