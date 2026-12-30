import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/pglite";
import { describe, expect, it } from "vitest";
import type { Database } from "../src/db";
import { importDawrahAttendees, parseDawrahCsv } from "../src/dawrah/csv";
import { getCertificatesReleasedAt } from "../src/dawrah/service";
import { createTestDb, schema } from "./helpers";

// The live import timed out: it made several round trips to the database per row, one after
// another, so a few hundred rows over the network ran past the 15-second request limit.

/** A CSV shaped like the attendance site's export (extra columns, some blank phones). */
function exportCsv(count: number, offset = 0) {
  const lines = ['"Name","Email","Phone","Status","Flier access","Certificate access","Registered"'];
  for (let i = offset; i < offset + count; i++) {
    const phone = i % 4 === 0 ? "" : `0803${String(1000000 + i).padStart(7, "0")}`;
    lines.push(`"Attendee Number ${"ABCDEFGHIJ"[i % 10]}${"KLMNOPQRST"[Math.floor(i / 10) % 10]}","person${i}@gmail.com","${phone}","Approved","Yes","Yes","2026-12-09T09:07:28.380833+00:00"`);
  }
  return lines.join("\n");
}

async function setup() {
  const { client, db: plain } = await createTestDb();
  await plain.insert(schema.dawrahDays).values([1, 2, 3].map((d) => ({ dayNumber: d, title: `Day ${d}` }))).onConflictDoNothing();
  // Same database, with every statement counted.
  const counter = { queries: 0 };
  const db = drizzle(client, { schema, logger: { logQuery: () => void counter.queries++ } }) as unknown as Database;
  return { client, db, counter };
}

describe("dawrah CSV import at scale", () => {
  it("imports a few hundred rows in a handful of queries", async () => {
    const { client, db, counter } = await setup();
    try {
      const parsed = parseDawrahCsv(exportCsv(300));
      expect(parsed.rows).toHaveLength(300);
      expect(parsed.rows.filter((r) => r.phoneNumber === null)).toHaveLength(75);

      counter.queries = 0;
      const result = await importDawrahAttendees(db, { dayNumber: 1, rows: parsed.rows, now: new Date("2026-12-09T10:00:00Z") });
      expect(result).toMatchObject({ imported: 300, alreadyPresent: 0, newAttendees: 300 });
      // Bounded by the number of chunks, not the number of rows.
      expect(counter.queries).toBeLessThan(25);
      const present = await client.query<{ n: number }>("select count(*)::int as n from dawrah_attendance where day_number = 1 and present");
      expect(present.rows[0]?.n).toBe(300);
    } finally {
      await client.close();
    }
  });

  it("keeps existing profiles, skips rows already present, and issues every attendee a certificate", async () => {
    const { client, db } = await setup();
    const now = new Date("2026-12-09T10:00:00Z");
    try {
      // Ten people checked in themselves on Days 2 and 3, one of them with a corrected name.
      const later = parseDawrahCsv(exportCsv(10)).rows;
      await importDawrahAttendees(db, { dayNumber: 2, rows: later, now });
      await importDawrahAttendees(db, { dayNumber: 3, rows: later.slice(0, 5), now });
      await client.query("update dawrah_attendees set official_name = 'Corrected Name' where email = 'person0@gmail.com'");

      // Day 1 sheet: the same ten plus ten new people.
      const day1 = parseDawrahCsv(exportCsv(20)).rows;
      expect(await importDawrahAttendees(db, { dayNumber: 1, rows: day1, now })).toMatchObject({ imported: 20, alreadyPresent: 0, newAttendees: 10 });

      const certs = await client.query<{ email: string; official_name: string; attended_days: number; is_active: boolean }>(
        "select a.email, c.official_name, c.attended_days, c.is_active from dawrah_certificates c join dawrah_attendees a on a.id = c.attendee_id order by a.email",
      );
      // Everyone has one, counting their days: five came on all three, five on Days 1 and 2, ten on Day 1 only.
      const days = Object.fromEntries(certs.rows.map((r) => [r.email, r.attended_days]));
      expect(days).toEqual(
        Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`person${i}@gmail.com`, i < 5 ? 3 : i < 10 ? 2 : 1])),
      );
      expect(certs.rows.every((r) => r.is_active)).toBe(true);
      expect(certs.rows.find((r) => r.email === "person0@gmail.com")?.official_name).toBe("Corrected Name");

      // Importing the same sheet again changes nothing.
      expect(await importDawrahAttendees(db, { dayNumber: 1, rows: day1, now })).toMatchObject({ imported: 0, alreadyPresent: 20, newAttendees: 0 });
      const profile = await client.query<{ official_name: string }>("select official_name from dawrah_attendees where email = 'person0@gmail.com'");
      expect(profile.rows[0]?.official_name).toBe("Corrected Name");
    } finally {
      await client.close();
    }
  });
  it("backfill migration issues certificates to everyone already at 2 of 3 days", async () => {
    const { client, db } = await setup();
    try {
      const people = await db
        .insert(schema.dawrahAttendees)
        .values(["two", "three", "lapsed", "one", "absent"].map((n) => ({ officialName: `Person ${n}`, email: `${n}@gmail.com` })))
        .returning({ id: schema.dawrahAttendees.id, email: schema.dawrahAttendees.email });
      const id = (n: string) => people.find((p) => p.email === `${n}@gmail.com`)!.id;
      const days = (n: string, present: boolean[]) => present.map((p, i) => ({ attendeeId: id(n), dayNumber: i + 1, present: p }));
      await db.insert(schema.dawrahAttendance).values([
        ...days("two", [true, true]),
        ...days("three", [true, true, true]),
        ...days("lapsed", [true, true, false]),
        ...days("one", [true]),
        ...days("absent", [true, false, false]),
      ]);
      // Under the old rule: "three" holds a certificate; "lapsed" had one that was switched off.
      await db.insert(schema.dawrahCertificates).values([
        { attendeeId: id("three"), officialName: "Person three", attendedDays: 3, totalDays: 3, issuedOn: "2026-12-01", verificationCode: "DW-THREE000000" },
        { attendeeId: id("lapsed"), officialName: "Person lapsed", attendedDays: 3, totalDays: 3, issuedOn: "2026-12-02", verificationCode: "DW-LAPSED00000", isActive: false },
      ]);

      await client.exec(readFileSync("src/db/migrations/0013_dawrah_two_day_certificates.sql", "utf8"));

      const certs = await client.query<{ email: string; attended_days: number; is_active: boolean; verification_code: string; issued_on: string }>(
        "select a.email, c.attended_days, c.is_active, c.verification_code, c.issued_on::text from dawrah_certificates c join dawrah_attendees a on a.id = c.attendee_id order by a.email",
      );
      expect(certs.rows.map((r) => [r.email, r.attended_days, r.is_active])).toEqual([
        ["lapsed@gmail.com", 2, true],
        ["three@gmail.com", 3, true],
        ["two@gmail.com", 2, true],
      ]);
      const byEmail = Object.fromEntries(certs.rows.map((r) => [r.email, r]));
      expect(byEmail["three@gmail.com"]).toMatchObject({ verification_code: "DW-THREE000000", issued_on: "2026-12-01" });
      expect(byEmail["lapsed@gmail.com"]).toMatchObject({ verification_code: "DW-LAPSED00000", issued_on: "2026-12-02" });
      expect(byEmail["two@gmail.com"]?.verification_code).toMatch(/^DW-[0-9A-F]{12}$/);
    } finally {
      await client.close();
    }
  });
  it("backfill migration issues a certificate to every attendee with a day; a required exam still counts", async () => {
    const { client, db } = await setup();
    const certs = async () =>
      (
        await client.query<{ email: string; attended_days: number; is_active: boolean; verification_code: string; issued_on: string }>(
          "select a.email, c.attended_days, c.is_active, c.verification_code, c.issued_on::text from dawrah_certificates c join dawrah_attendees a on a.id = c.attendee_id order by a.email",
        )
      ).rows;
    const backfill = () => client.exec(readFileSync("src/db/migrations/0023_dawrah_certificate_every_attendee.sql", "utf8"));
    try {
      const people = await db
        .insert(schema.dawrahAttendees)
        .values(["one", "two", "unmarked", "taker"].map((n) => ({ officialName: `Person ${n}`, email: `${n}@gmail.com` })))
        .returning({ id: schema.dawrahAttendees.id, email: schema.dawrahAttendees.email });
      const id = (n: string) => people.find((p) => p.email === `${n}@gmail.com`)!.id;
      const days = (n: string, present: boolean[]) => present.map((p, i) => ({ attendeeId: id(n), dayNumber: i + 1, present: p }));
      await db.insert(schema.dawrahAttendance).values([...days("one", [true]), ...days("two", [true, true]), ...days("unmarked", [false]), ...days("taker", [false, false, true])]);
      // Under the old rule only "two" held a certificate.
      await db.insert(schema.dawrahCertificates).values({ attendeeId: id("two"), officialName: "Person two", attendedDays: 2, totalDays: 3, issuedOn: "2026-12-10", verificationCode: "DW-TWO0000000" });

      // While the exam is required, only those who passed it (or already qualified) get one.
      const startedAt = new Date("2026-12-10T09:00:00Z");
      await db.insert(schema.dawrahExam).values({ title: "Dawrah Exam", durationMinutes: 20, passPercent: 50, requiredForCertificate: true });
      await db.insert(schema.dawrahExamAttempts).values({
        attendeeId: id("taker"),
        tokenHash: "x",
        questionOrder: [],
        startedAt,
        deadlineAt: new Date(startedAt.getTime() + 60_000),
        submittedAt: startedAt,
        score: 1,
        total: 1,
        passed: true,
      });
      await backfill();
      expect((await certs()).map((r) => [r.email, r.attended_days, r.is_active])).toEqual([
        ["taker@gmail.com", 1, true],
        ["two@gmail.com", 2, true],
      ]);

      // Not required (as at the December 2026 Dawrah): everyone with a day has one.
      await client.exec("update dawrah_exam set required_for_certificate = false");
      await backfill();
      const rows = await certs();
      expect(rows.map((r) => [r.email, r.attended_days, r.is_active])).toEqual([
        ["one@gmail.com", 1, true],
        ["taker@gmail.com", 1, true],
        ["two@gmail.com", 2, true],
      ]);
      const byEmail = Object.fromEntries(rows.map((r) => [r.email, r]));
      expect(byEmail["two@gmail.com"]).toMatchObject({ verification_code: "DW-TWO0000000", issued_on: "2026-12-10" });
      expect(byEmail["one@gmail.com"]?.verification_code).toMatch(/^DW-[0-9A-F]{12}$/);
    } finally {
      await client.close();
    }
  });
  it("treats certificates as hidden when the settings table doesn't exist yet", async () => {
    const { client, db } = await setup();
    try {
      await client.exec("update dawrah_settings set certificates_released_at = now()");
      expect(await getCertificatesReleasedAt(db)).toBeInstanceOf(Date);
      await client.exec("drop table dawrah_settings");
      expect(await getCertificatesReleasedAt(db)).toBeNull();
    } finally {
      await client.close();
    }
  });
});
