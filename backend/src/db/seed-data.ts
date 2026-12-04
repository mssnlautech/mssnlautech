import { eq } from "drizzle-orm";
import type { Database } from "./index";
import * as t from "./schema";

// Fake local-development data. Safe to run twice. The runner (seed.ts) holds the guards;
// this function is separate so tests can seed an in-process database.

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export async function seedDatabase(db: Database) {
  const aisha = id(1);
  const yusuf = id(2);
  const event = id(10);
  const test = id(20);

  await db.transaction(async (tx) => {
    // Auth users first (members reference them). No credential accounts: seeded people cannot sign in.
    await tx
      .insert(t.user)
      .values([
        { id: "seed-user-aisha", name: "Aisha Bello", email: "seed.aisha@example.com", emailVerified: true },
        { id: "seed-user-yusuf", name: "Yusuf Ibrahim", email: "seed.yusuf@example.com", emailVerified: true },
      ])
      .onConflictDoNothing();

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
          verificationStatus: "verified",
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
      .values({ id: id(80), name: "Seed Entrant", email: "seed.entrant@example.com", matricNumber: "2023000080", category: "main", question: 1, originalityConfirmedAt: new Date("2026-12-01T10:00:00+01:00"), status: "reviewed" })
      .onConflictDoNothing();
    await tx
      .insert(t.goldenInkCertificates)
      .values({ id: id(81), submissionId: id(80), name: "Seed Entrant", status: "participant", issuedOn: "2027-01-31", verificationCode: "GI-SEEDSEED0001" })
      .onConflictDoNothing();
  });
}
