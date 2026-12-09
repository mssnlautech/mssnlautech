import { drizzle } from "drizzle-orm/pglite";
import { describe, expect, it } from "vitest";
import type { Database } from "../src/db";
import { importDawrahAttendees, parseDawrahCsv } from "../src/dawrah/csv";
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

  it("keeps existing profiles, skips rows already present, and unlocks certificates at 75%", async () => {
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
      // Three of three days: the five who came on all days. Two of three (67%) is not enough.
      expect(certs.rows.map((r) => r.email).sort()).toEqual(["person0@gmail.com", "person1@gmail.com", "person2@gmail.com", "person3@gmail.com", "person4@gmail.com"]);
      expect(certs.rows.every((r) => r.attended_days === 3 && r.is_active)).toBe(true);
      expect(certs.rows.find((r) => r.email === "person0@gmail.com")?.official_name).toBe("Corrected Name");

      // Importing the same sheet again changes nothing.
      expect(await importDawrahAttendees(db, { dayNumber: 1, rows: day1, now })).toMatchObject({ imported: 0, alreadyPresent: 20, newAttendees: 0 });
      const profile = await client.query<{ official_name: string }>("select official_name from dawrah_attendees where email = 'person0@gmail.com'");
      expect(profile.rows[0]?.official_name).toBe("Corrected Name");
    } finally {
      await client.close();
    }
  });
});
