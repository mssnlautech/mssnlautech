import { eq } from "drizzle-orm";
import { loadEnv } from "../env";
import { createLogger } from "../logger";
import { createDb } from "./index";
import * as t from "./schema";

// Local development data only. Everything here is fake. Run with: ALLOW_SEED=true npm run db:seed

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function main() {
  // Two independent guards, both must pass.
  if (process.env.NODE_ENV === "production") {
    process.stderr.write("Refusing to seed: NODE_ENV is production.\n");
    process.exit(1);
  }
  if (process.env.ALLOW_SEED !== "true") {
    process.stderr.write("Refusing to seed: set ALLOW_SEED=true to confirm this is a development database.\n");
    process.exit(1);
  }

  const env = loadEnv();
  const log = createLogger(env.LOG_LEVEL);
  const { db, pool } = createDb(env.DATABASE_URL, log);

  const aisha = id(1);
  const yusuf = id(2);
  const event = id(10);
  const test = id(20);

  try {
    await db.transaction(async (tx) => {
      await tx
        .insert(t.members)
        .values([
          {
            id: aisha,
            userId: "seed-user-aisha",
            fullName: "Aisha Bello",
            matricNumber: "2022000001",
            faculty: "Engineering and Technology",
            department: "Computer Engineering",
            level: "300",
            gender: "female",
            residentialArea: "Under G",
          },
          {
            id: yusuf,
            userId: "seed-user-yusuf",
            fullName: "Yusuf Ibrahim",
            matricNumber: "2021000002",
            faculty: "Pure and Applied Sciences",
            department: "Mathematics",
            level: "400",
            gender: "male",
            residentialArea: "Stadium",
          },
        ])
        .onConflictDoNothing();

      const [superAdmin] = await tx.select({ id: t.roles.id }).from(t.roles).where(eq(t.roles.key, "super_admin"));
      if (superAdmin) {
        await tx.insert(t.memberRoles).values({ memberId: yusuf, roleId: superAdmin.id }).onConflictDoNothing();
      }

      await tx
        .insert(t.dues)
        .values([
          { id: id(30), memberId: aisha, session: "2025/2026", amountKobo: 150_000, status: "paid", paidAt: new Date("2025-10-20T10:00:00Z") },
          { id: id(31), memberId: aisha, session: "2026/2027", amountKobo: 200_000 },
        ])
        .onConflictDoNothing();

      await tx
        .insert(t.payments)
        .values({
          id: id(40),
          memberId: aisha,
          duesId: id(30),
          kind: "dues",
          description: "Annual dues 2025/2026",
          amountKobo: 150_000,
          provider: "paystack",
          providerReference: "seed-ref-000001",
          status: "succeeded",
          paidAt: new Date("2025-10-20T10:00:00Z"),
          receiptReference: "RCP-SEED-0001",
        })
        .onConflictDoNothing();

      await tx
        .insert(t.events)
        .values({ id: event, slug: "seed-friday-lecture", title: "Seed Friday Lecture", startsAt: new Date("2027-01-15T15:00:00Z"), venue: "Main Auditorium", capacity: 500 })
        .onConflictDoNothing();
      await tx.insert(t.tickets).values({ id: id(50), memberId: aisha, eventSlug: "seed-friday-lecture" }).onConflictDoNothing();

      await tx.insert(t.gpaRecords).values({ id: id(60), memberId: aisha, cgpa: "3.62", target: "4.00", unitsCompleted: 96 }).onConflictDoNothing();

      await tx
        .insert(t.hostelRequests)
        .values({ id: id(70), memberId: aisha, preferredArea: "Under G", roomType: "Self-contained", budgetLabel: "Up to 150k", notes: "Close to the faculty, quiet." })
        .onConflictDoNothing();

      await tx
        .insert(t.cbtTests)
        .values({
          id: test,
          slug: "seed-mth101-practice",
          kind: "tutorial",
          title: "Practice set",
          courseCode: "MTH101",
          description: "Fake practice test for local development.",
          durationMinutes: 15,
          questionCount: 2,
          isPublished: true,
        })
        .onConflictDoNothing();
      await tx
        .insert(t.cbtQuestions)
        .values([
          {
            id: id(21),
            testId: test,
            subject: "Algebra",
            type: "mcq",
            prompt: "If 3x + 7 = 22, what is x?",
            options: [
              { id: "a", text: "3" },
              { id: "b", text: "5" },
              { id: "c", text: "7" },
            ],
            position: 1,
          },
          { id: id(22), testId: test, subject: "Indices", type: "short", prompt: "Evaluate 2^3 x 2^2.", position: 2 },
        ])
        .onConflictDoNothing();
      await tx
        .insert(t.cbtAnswerKeys)
        .values([
          { id: id(23), questionId: id(21), acceptedAnswers: ["b"], explanation: "3x = 15, so x = 5." },
          { id: id(24), questionId: id(22), acceptedAnswers: ["32"], explanation: "Add the indices: 2^5 = 32." },
        ])
        .onConflictDoNothing();

      await tx
        .insert(t.goldenInkSubmissions)
        .values({ id: id(80), name: "Seed Entrant", email: "seed.entrant@example.com", title: "A fake essay title", status: "reviewed" })
        .onConflictDoNothing();
      await tx
        .insert(t.goldenInkCertificates)
        .values({ id: id(81), submissionId: id(80), name: "Seed Entrant", status: "participant", issuedOn: "2027-01-31", verificationCode: "GI-SEEDSEED0001" })
        .onConflictDoNothing();
    });
    log.info("seed complete");
  } catch (err) {
    log.error({ err }, "seed failed");
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  process.stderr.write(`Seed failed: ${err instanceof Error ? err.message : "unknown error"}\n`);
  process.exit(1);
});
