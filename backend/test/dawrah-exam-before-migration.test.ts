import { describe, expect, it } from "vitest";
import { syncDawrahCertificate } from "../src/dawrah/service";
import { createTestDb, schema } from "./helpers";

// The backend may go live before migration 0015 creates the exam tables. Check-in must keep
// working meanwhile: it syncs certificates inside a transaction, where one failed query about a
// missing table would abort everything.

describe("dawrah before the exam migration", () => {
  it("issues certificates inside a transaction when the exam tables don't exist yet", async () => {
    const { client, db } = await createTestDb();
    try {
      await client.exec("drop table dawrah_exam_attempts; drop table dawrah_exam_questions; drop table dawrah_exam;");
      const [attendee] = await db.insert(schema.dawrahAttendees).values({ officialName: "Before Migration", email: "before@gmail.com" }).returning();
      await db.insert(schema.dawrahAttendance).values([1, 2].map((dayNumber) => ({ attendeeId: attendee!.id, dayNumber, present: true })));

      const certificate = await db.transaction((tx) => syncDawrahCertificate(tx, attendee!.id, attendee!.officialName, new Date()));
      expect(certificate?.attendedDays).toBe(2);
    } finally {
      await client.close();
    }
  });
});
