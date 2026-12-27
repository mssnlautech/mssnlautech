import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { normaliseNigerianMobile } from "../src/domain/hostel";
import { call, createSignedInUser, createVerifiedMember, giveRole, makeApp, schema, type TestApp } from "./helpers";

let t: TestApp;
beforeAll(async () => {
  t = await makeApp();
});
afterAll(async () => {
  await t.close();
});

const matric = (u: { body: Record<string, unknown> }) => u.body.matricNumber as string;
const auditFor = async (action: string) => (await t.db.select().from(schema.auditLog)).filter((r) => r.action === action);

describe("GPA", () => {
  const record = {
    cgpa: 3.62,
    target: 4,
    unitsCompleted: 96,
    planner: { courses: [{ id: "c1", code: "MTH 201", units: 3, grade: "A" }, { id: "c2", code: "", units: 2, grade: "" }] },
  };

  it("starts empty, saves, and reads back as numbers", async () => {
    const u = await createSignedInUser(t);
    expect((await call(t, "GET", "/api/gpa", undefined, { cookie: u.cookie })).json()).toEqual({ gpa: null });

    const saved = await call(t, "PUT", "/api/gpa", record, { cookie: u.cookie });
    expect(saved.statusCode).toBe(200);
    const { gpa } = (await call(t, "GET", "/api/gpa", undefined, { cookie: u.cookie })).json();
    expect(gpa).toMatchObject({ cgpa: 3.62, target: 4, scale: 5, unitsCompleted: 96, planner: record.planner });

    // A second save replaces the first.
    await call(t, "PUT", "/api/gpa", { ...record, cgpa: 3.7, planner: null }, { cookie: u.cookie });
    const again = (await call(t, "GET", "/api/gpa", undefined, { cookie: u.cookie })).json().gpa;
    expect(again.cgpa).toBe(3.7);
    expect(again.planner).toBeNull();
  });

  it("is private to each member and needs a session", async () => {
    const a = await createSignedInUser(t);
    const b = await createSignedInUser(t);
    await call(t, "PUT", "/api/gpa", record, { cookie: a.cookie });
    expect((await call(t, "GET", "/api/gpa", undefined, { cookie: b.cookie })).json()).toEqual({ gpa: null });
    expect((await call(t, "GET", "/api/gpa")).statusCode).toBe(401);
  });

  it("rejects values outside the scale and oversized planners", async () => {
    const u = await createSignedInUser(t);
    for (const bad of [
      { ...record, cgpa: 5.01 },
      { ...record, target: -1 },
      { ...record, unitsCompleted: 401 },
      { ...record, planner: { courses: [{ id: "x", code: "<script>", units: 3, grade: "A" }] } },
      { ...record, planner: { courses: [{ id: "x", code: "MTH101", units: 3, grade: "A+" }] } },
      { ...record, planner: { courses: Array.from({ length: 41 }, (_, i) => ({ id: `c${i}`, code: "", units: 1, grade: "" })) } },
    ]) {
      expect((await call(t, "PUT", "/api/gpa", bad, { cookie: u.cookie })).statusCode).toBe(400);
    }
  });
});

describe("profile", () => {
  it("returns the email on /api/me and lets a member edit their details", async () => {
    const u = await createSignedInUser(t);
    const me = (await call(t, "GET", "/api/me", undefined, { cookie: u.cookie })).json();
    expect(me.email).toBe(u.email);

    const res = await call(t, "PATCH", "/api/me/profile", { level: "400", department: "  Electrical   Engineering " }, { cookie: u.cookie });
    expect(res.statusCode).toBe(200);
    expect(res.json().profile).toMatchObject({ level: "400", department: "Electrical Engineering" });
    const after = (await call(t, "GET", "/api/me", undefined, { cookie: u.cookie })).json();
    expect(after.profile).toMatchObject({ level: "400", department: "Electrical Engineering" });

    const rows = await auditFor("member.profile_updated");
    expect(rows.some((r) => (r.detail as { fields: string }).fields === "department,level")).toBe(true);
  });

  it("never changes the matric number or verification status, and validates fields", async () => {
    const u = await createSignedInUser(t);
    await call(t, "PATCH", "/api/me/profile", { matricNumber: "2023000999", verificationStatus: "verified", level: "200" }, { cookie: u.cookie });
    const me = (await call(t, "GET", "/api/me", undefined, { cookie: u.cookie })).json();
    expect(me.profile.matricNumber).toBe(matric(u));
    expect(me.verificationStatus).toBe("unverified");

    expect((await call(t, "PATCH", "/api/me/profile", { faculty: "Wizardry" }, { cookie: u.cookie })).statusCode).toBe(400);
    expect((await call(t, "PATCH", "/api/me/profile", {}, { cookie: u.cookie })).statusCode).toBe(400);
  });

  it("locks name and gender once the member is verified", async () => {
    const u = await createVerifiedMember(t);
    const res = await call(t, "PATCH", "/api/me/profile", { fullName: "Someone Else" }, { cookie: u.cookie });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe("field_locked");
    // Other fields still change, and re-sending the current name is not a change.
    const ok = await call(t, "PATCH", "/api/me/profile", { fullName: u.body.fullName, level: "500" }, { cookie: u.cookie });
    expect(ok.statusCode).toBe(200);
  });
});

describe("hostel requests", () => {
  const body = { preferredArea: "Under G", roomType: "Self-contain", budget: "100k-200k", moveIn: "asap", whatsapp: "0803 123 4567", notes: " Near Engineering " };

  it("normalises Nigerian mobile numbers", () => {
    expect(normaliseNigerianMobile("0803 123 4567")).toBe("+2348031234567");
    expect(normaliseNigerianMobile("+234 (803) 123-4567")).toBe("+2348031234567");
    expect(normaliseNigerianMobile("2349061234567")).toBe("+2349061234567");
    expect(normaliseNigerianMobile("0123 456 7890")).toBeNull();
    expect(normaliseNigerianMobile("0803123456")).toBeNull();
  });

  it("is for verified members, one open request at a time", async () => {
    const unverified = await createSignedInUser(t);
    const denied = await call(t, "POST", "/api/hostel/requests", body, { cookie: unverified.cookie });
    expect(denied.statusCode).toBe(403);
    expect(denied.json().error.code).toBe("member_not_verified");

    const u = await createVerifiedMember(t);
    const res = await call(t, "POST", "/api/hostel/requests", body, { cookie: u.cookie });
    expect(res.statusCode).toBe(201);
    const created = res.json().request;
    expect(created).toMatchObject({ preferredArea: "Under G", budgetLabel: "₦100,000 – ₦200,000", status: "submitted", notes: "Near Engineering" });
    expect(created.reference).toMatch(/^HR-[0-9A-F]{10}$/);
    // The member's own view doesn't echo the phone number back.
    expect(created.whatsapp).toBeUndefined();

    const second = await call(t, "POST", "/api/hostel/requests", body, { cookie: u.cookie });
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe("request_open");

    const mine = (await call(t, "GET", "/api/hostel/requests", undefined, { cookie: u.cookie })).json().requests;
    expect(mine).toHaveLength(1);
  });

  it("validates the form", async () => {
    const u = await createVerifiedMember(t);
    for (const bad of [
      { ...body, preferredArea: "Mars" },
      { ...body, roomType: "Mansion" },
      { ...body, budget: "free" },
      { ...body, moveIn: "never" },
      { ...body, whatsapp: "12345" },
      { ...body, notes: "x".repeat(501) },
    ]) {
      expect((await call(t, "POST", "/api/hostel/requests", bad, { cookie: u.cookie })).statusCode).toBe(400);
    }
  });

  it("lets Welfare work the queue, emails the member on a match, and audits each step", async () => {
    const welfare = await createSignedInUser(t);
    await giveRole(t.db, matric(welfare), "welfare");
    const u = await createVerifiedMember(t);
    const { reference } = (await call(t, "POST", "/api/hostel/requests", body, { cookie: u.cookie })).json().request;

    // Members can't see the queue or change a request.
    expect((await call(t, "GET", "/api/admin/hostel/requests", undefined, { cookie: u.cookie })).statusCode).toBe(403);
    expect((await call(t, "PATCH", `/api/admin/hostel/requests/${reference}`, { status: "closed" }, { cookie: u.cookie })).statusCode).toBe(403);

    const queue = (await call(t, "GET", "/api/admin/hostel/requests", undefined, { cookie: welfare.cookie })).json().requests;
    const entry = queue.find((r: { reference: string }) => r.reference === reference);
    expect(entry).toMatchObject({ whatsapp: "+2348031234567", member: { matricNumber: matric(u) } });

    const url = `/api/admin/hostel/requests/${reference.toLowerCase()}`;
    expect((await call(t, "PATCH", url, { status: "reviewing" }, { cookie: welfare.cookie })).statusCode).toBe(200);
    // A match must carry its details.
    expect((await call(t, "PATCH", url, { status: "matched" }, { cookie: welfare.cookie })).statusCode).toBe(400);
    const match = { hostelName: "Al-Barakah Lodge", area: "Adenike", contact: "Mr Adewale, 0803 000 0000" };
    const matched = await call(t, "PATCH", url, { status: "matched", match }, { cookie: welfare.cookie });
    expect(matched.statusCode).toBe(200);

    await t.settle();
    const mail = [...t.sent].reverse().find((m) => m.to === u.email);
    expect(mail?.subject).toContain(reference);
    expect(mail?.text).toContain("Al-Barakah Lodge");

    const mine = (await call(t, "GET", "/api/hostel/requests", undefined, { cookie: u.cookie })).json().requests[0];
    expect(mine).toMatchObject({ status: "matched", match });

    // Closed is final.
    expect((await call(t, "PATCH", url, { status: "closed" }, { cookie: welfare.cookie })).statusCode).toBe(200);
    const reopen = await call(t, "PATCH", url, { status: "reviewing" }, { cookie: welfare.cookie });
    expect(reopen.statusCode).toBe(409);

    // With the first one closed, the member may ask again.
    expect((await call(t, "POST", "/api/hostel/requests", body, { cookie: u.cookie })).statusCode).toBe(201);

    const rows = await auditFor("hostel.request_updated");
    expect(rows.filter((r) => (r.detail as { to: string }).to === "matched").length).toBeGreaterThan(0);
  });

  it("gives Welfare one request by reference, per-status counts and an all filter", async () => {
    const welfare = await createSignedInUser(t);
    await giveRole(t.db, matric(welfare), "welfare");
    const u = await createVerifiedMember(t, { department: "Civil Engineering" });
    const { reference } = (await call(t, "POST", "/api/hostel/requests", body, { cookie: u.cookie })).json().request;

    const one = await call(t, "GET", `/api/admin/hostel/requests/${reference}`, undefined, { cookie: welfare.cookie });
    expect(one.statusCode).toBe(200);
    expect(one.json().request).toMatchObject({ reference, status: "submitted", member: { matricNumber: matric(u), department: "Civil Engineering" } });
    expect(typeof one.json().request.updatedAt).toBe("string");
    expect((await call(t, "GET", "/api/admin/hostel/requests/HR-0000000000", undefined, { cookie: welfare.cookie })).statusCode).toBe(404);
    expect((await call(t, "GET", `/api/admin/hostel/requests/${reference}`, undefined, { cookie: u.cookie })).statusCode).toBe(403);

    const list = (await call(t, "GET", "/api/admin/hostel/requests?status=all", undefined, { cookie: welfare.cookie })).json();
    expect(list.requests.some((r: { reference: string }) => r.reference === reference)).toBe(true);
    expect(list.counts.submitted).toBeGreaterThanOrEqual(1);
    expect(Object.keys(list.counts).sort()).toEqual(["closed", "matched", "reviewing", "submitted"]);
  });
});

describe("events and tickets", () => {
  const soon = () => new Date(Date.now() + 7 * 86_400_000).toISOString();

  async function admin() {
    const a = await createSignedInUser(t);
    await giveRole(t.db, matric(a), "super_admin");
    return a;
  }

  it("lets an admin publish ticketing details, and nobody else", async () => {
    const a = await admin();
    const u = await createSignedInUser(t);
    const event = { title: "Friday Lecture", startsAt: soon(), venue: "Main Auditorium", capacity: 2 };
    expect((await call(t, "PUT", "/api/admin/events/friday-lecture", event, { cookie: u.cookie })).statusCode).toBe(403);
    expect((await call(t, "PUT", "/api/admin/events/friday-lecture", event, { cookie: a.cookie })).statusCode).toBe(200);
    expect((await call(t, "PUT", "/api/admin/events/Bad_Slug", event, { cookie: a.cookie })).statusCode).toBe(400);
  });

  it("lets the PRO run events and the door, but not other admin sections", async () => {
    const pro = await createSignedInUser(t);
    await giveRole(t.db, matric(pro), "pro");
    const event = { title: "PRO Lecture", startsAt: soon(), venue: "Main Auditorium" };
    expect((await call(t, "PUT", "/api/admin/events/pro-lecture", event, { cookie: pro.cookie })).statusCode).toBe(200);
    expect((await call(t, "GET", "/api/admin/events/pro-lecture/tickets", undefined, { cookie: pro.cookie })).statusCode).toBe(200);
    expect((await call(t, "GET", "/api/admin/hostel/requests", undefined, { cookie: pro.cookie })).statusCode).toBe(403);
  });

  it("lists ticketed events with seats taken, and won't cut capacity below tickets issued", async () => {
    // Its own app: the shared one is near the per-IP limit on email confirmations.
    const f = await makeApp();
    try {
      const pro = await createSignedInUser(f);
      await giveRole(f.db, matric(pro), "pro");
      await call(f, "PUT", "/api/admin/events/list-test", { title: "List Test", startsAt: soon(), venue: "Hall", capacity: 5 }, { cookie: pro.cookie });
      const a = await createVerifiedMember(f);
      const b = await createVerifiedMember(f);
      for (const m of [a, b]) expect((await call(f, "POST", "/api/events/list-test/registration", {}, { cookie: m.cookie })).statusCode).toBe(201);

      const { events } = (await call(f, "GET", "/api/admin/events", undefined, { cookie: pro.cookie })).json();
      expect(events.find((e: { slug: string }) => e.slug === "list-test")).toMatchObject({ title: "List Test", capacity: 5, ticketsIssued: 2, checkedIn: 0 });
      expect((await call(f, "GET", "/api/admin/events", undefined, { cookie: a.cookie })).statusCode).toBe(403);

      const cut = await call(f, "PUT", "/api/admin/events/list-test", { title: "List Test", startsAt: soon(), venue: "Hall", capacity: 1 }, { cookie: pro.cookie });
      expect(cut.statusCode).toBe(409);
      expect(cut.json().error.code).toBe("capacity_below_tickets");
      expect((await call(f, "PUT", "/api/admin/events/list-test", { title: "List Test", startsAt: soon(), venue: "Hall", capacity: 2 }, { cookie: pro.cookie })).statusCode).toBe(200);

      // The PRO closes registration early: nobody new gets in, ticket holders keep theirs.
      await call(f, "PUT", "/api/admin/events/list-test", { title: "List Test", startsAt: soon(), venue: "Hall", capacity: 5 }, { cookie: pro.cookie });
      const url = "/api/admin/events/list-test/registration";
      expect((await call(f, "PATCH", url, { open: false }, { cookie: a.cookie })).statusCode).toBe(403);
      const closed = await call(f, "PATCH", url, { open: false }, { cookie: pro.cookie });
      expect(closed.json()).toEqual({ event: { slug: "list-test", registrationOpen: false } });
      const c = await createVerifiedMember(f);
      expect((await call(f, "GET", "/api/events/list-test", undefined, { cookie: c.cookie })).json().event.registrationOpen).toBe(false);
      const refused = await call(f, "POST", "/api/events/list-test/registration", {}, { cookie: c.cookie });
      expect(refused.statusCode).toBe(409);
      expect(refused.json().error.code).toBe("registration_closed");
      expect((await call(f, "POST", "/api/events/list-test/registration", {}, { cookie: a.cookie })).statusCode).toBe(200);
      const listed = (await call(f, "GET", "/api/admin/events", undefined, { cookie: pro.cookie })).json().events;
      expect(listed.find((e: { slug: string }) => e.slug === "list-test").registrationOpen).toBe(false);
      // Saving ticketing details doesn't reopen it.
      await call(f, "PUT", "/api/admin/events/list-test", { title: "List Test", startsAt: soon(), venue: "Main Hall", capacity: 5 }, { cookie: pro.cookie });
      expect((await call(f, "GET", "/api/events/list-test", undefined, { cookie: c.cookie })).json().event.registrationOpen).toBe(false);

      await call(f, "PATCH", url, { open: true }, { cookie: pro.cookie });
      expect((await call(f, "POST", "/api/events/list-test/registration", {}, { cookie: c.cookie })).statusCode).toBe(201);
      expect((await call(f, "PATCH", "/api/admin/events/no-such-event/registration", { open: true }, { cookie: pro.cookie })).statusCode).toBe(404);
      const audited = (await f.db.select().from(schema.auditLog)).filter((r) => r.action === "event.registration_changed");
      expect(audited.map((r) => (r.detail as { open: boolean }).open)).toEqual([false, true]);
    } finally {
      await f.close();
    }
  });

  it("issues one ticket per member, emails it, and stops at capacity", async () => {
    const a = await admin();
    await call(t, "PUT", "/api/admin/events/small-halaqah", { title: "Small Halaqah", startsAt: soon(), venue: "Room 1", capacity: 2 }, { cookie: a.cookie });
    const [m1, m2, m3] = [await createSignedInUser(t), await createSignedInUser(t), await createSignedInUser(t)];

    const first = await call(t, "POST", "/api/events/small-halaqah/registration", undefined, { cookie: m1.cookie });
    expect(first.statusCode).toBe(201);
    const { ticket } = first.json();
    expect(ticket.code).toMatch(/^T-[0-9A-F]{16}$/);

    // Registering again returns the same ticket.
    const repeat = await call(t, "POST", "/api/events/small-halaqah/registration", undefined, { cookie: m1.cookie });
    expect(repeat.statusCode).toBe(200);
    expect(repeat.json().ticket.code).toBe(ticket.code);

    expect((await call(t, "POST", "/api/events/small-halaqah/registration", undefined, { cookie: m2.cookie })).statusCode).toBe(201);
    const full = await call(t, "POST", "/api/events/small-halaqah/registration", undefined, { cookie: m3.cookie });
    expect(full.statusCode).toBe(409);
    expect(full.json().error.code).toBe("event_full");

    const status = (await call(t, "GET", "/api/events/small-halaqah", undefined, { cookie: m3.cookie })).json();
    expect(status.event.seatsLeft).toBe(0);
    expect(status.ticket).toBeNull();

    // Cancelling frees the seat; re-registering revives the same code.
    expect((await call(t, "DELETE", "/api/events/small-halaqah/registration", undefined, { cookie: m2.cookie })).statusCode).toBe(200);
    expect((await call(t, "POST", "/api/events/small-halaqah/registration", undefined, { cookie: m3.cookie })).statusCode).toBe(201);

    await t.settle();
    const mail = [...t.sent].reverse().find((m) => m.to === m1.email);
    expect(mail?.text).toContain(ticket.code);
  });

  it("shows members only their own tickets", async () => {
    const a = await admin();
    await call(t, "PUT", "/api/admin/events/usrah-night", { title: "Usrah Night", startsAt: soon(), venue: "Central Mosque" }, { cookie: a.cookie });
    const owner = await createSignedInUser(t);
    const other = await createSignedInUser(t);
    const { ticket } = (await call(t, "POST", "/api/events/usrah-night/registration", undefined, { cookie: owner.cookie })).json();

    const list = (await call(t, "GET", "/api/tickets", undefined, { cookie: owner.cookie })).json().tickets;
    expect(list.map((x: { code: string }) => x.code)).toContain(ticket.code);
    expect((await call(t, "GET", `/api/tickets/${ticket.code.toLowerCase()}`, undefined, { cookie: owner.cookie })).statusCode).toBe(200);
    expect((await call(t, "GET", `/api/tickets/${ticket.code}`, undefined, { cookie: other.cookie })).statusCode).toBe(404);
  });

  it("refuses registration once the event has started", async () => {
    const a = await admin();
    await call(t, "PUT", "/api/admin/events/past-event", { title: "Past", startsAt: new Date(Date.now() - 3_600_000).toISOString(), venue: "Hall" }, { cookie: a.cookie });
    const u = await createSignedInUser(t);
    const res = await call(t, "POST", "/api/events/past-event/registration", undefined, { cookie: u.cookie });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("registration_closed");
    expect((await call(t, "POST", "/api/events/no-such-event/registration", undefined, { cookie: u.cookie })).statusCode).toBe(404);
  });

  it("checks a ticket in once, for the door team only", async () => {
    const a = await admin();
    await call(t, "PUT", "/api/admin/events/door-test", { title: "Door Test", startsAt: soon(), venue: "Hall" }, { cookie: a.cookie });
    const u = await createSignedInUser(t);
    const { ticket } = (await call(t, "POST", "/api/events/door-test/registration", undefined, { cookie: u.cookie })).json();
    const url = `/api/admin/tickets/${ticket.code}/check-in`;

    expect((await call(t, "POST", url, undefined, { cookie: u.cookie })).statusCode).toBe(403);
    // At another event's door it is turned away, and stays valid.
    const wrongDoor = await call(t, "POST", url, { eventSlug: "some-other-event" }, { cookie: a.cookie });
    expect(wrongDoor.statusCode).toBe(409);
    expect(wrongDoor.json().error.code).toBe("wrong_event");
    expect(wrongDoor.json().error.details).toEqual({ eventSlug: "door-test", eventTitle: "Door Test" });
    const ok = await call(t, "POST", url, { eventSlug: "door-test" }, { cookie: a.cookie });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().holder.matricNumber).toBe(matric(u));
    const twice = await call(t, "POST", url, undefined, { cookie: a.cookie });
    expect(twice.statusCode).toBe(409);
    expect(twice.json().error.code).toBe("already_checked_in");
    // The door is told when, and whose, so it can ask the person in front of it.
    expect(twice.json().error.details).toEqual({ checkedInAt: ok.json().ticket.checkedInAt, fullName: ok.json().holder.fullName });

    // A used ticket can't be cancelled.
    expect((await call(t, "DELETE", "/api/events/door-test/registration", undefined, { cookie: u.cookie })).statusCode).toBe(404);

    const list = (await call(t, "GET", "/api/admin/events/door-test/tickets", undefined, { cookie: a.cookie })).json().tickets;
    expect(list[0]).toMatchObject({ status: "checked_in", matricNumber: matric(u) });
    const [row] = await t.db.select().from(schema.tickets).where(eq(schema.tickets.code, ticket.code));
    expect(row!.checkedInAt).not.toBeNull();
  });

  it("lets a ticket checker work the door, and nothing else", async () => {
    // Its own app: the shared one is near the per-IP limit on email confirmations.
    const f = await makeApp();
    try {
      const pro = await createSignedInUser(f);
      await giveRole(f.db, matric(pro), "pro");
      const checker = await createSignedInUser(f);
      await giveRole(f.db, matric(checker), "ticket_checker");
      const event = { title: "Checker Door", startsAt: soon(), venue: "Hall" };
      await call(f, "PUT", "/api/admin/events/checker-door", event, { cookie: pro.cookie });
      const u = await createSignedInUser(f);
      const { ticket } = (await call(f, "POST", "/api/events/checker-door/registration", undefined, { cookie: u.cookie })).json();

      // The door picks its event from the list, then checks the ticket in.
      const listed = await call(f, "GET", "/api/admin/events", undefined, { cookie: checker.cookie });
      expect(listed.statusCode).toBe(200);
      expect(listed.json().events.find((e: { slug: string }) => e.slug === "checker-door")).toMatchObject({ ticketsIssued: 1, checkedIn: 0 });
      const ok = await call(f, "POST", `/api/admin/tickets/${ticket.code}/check-in`, { eventSlug: "checker-door" }, { cookie: checker.cookie });
      expect(ok.statusCode).toBe(200);
      expect(ok.json().holder.matricNumber).toBe(matric(u));

      // No editing events, opening or closing registration, or reading the attendee list.
      expect((await call(f, "PUT", "/api/admin/events/checker-door", event, { cookie: checker.cookie })).statusCode).toBe(403);
      expect((await call(f, "PUT", "/api/admin/events/checker-new", event, { cookie: checker.cookie })).statusCode).toBe(403);
      expect((await call(f, "PATCH", "/api/admin/events/checker-door/registration", { open: false }, { cookie: checker.cookie })).statusCode).toBe(403);
      expect((await call(f, "GET", "/api/admin/events/checker-door/tickets", undefined, { cookie: checker.cookie })).statusCode).toBe(403);
    } finally {
      await f.close();
    }
  });
});
