import { and, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "../db";
import { dawrahExam, dawrahExamAttempts } from "../db/schema";
import { examPercent } from "../domain/dawrah-exam";

// What the exam means for certificates. Kept apart from exam.ts so the certificate code
// (service.ts) can use it without importing the exam routes' logic, which imports service.ts.

type DbRead = Pick<Database, "select">;

/** required: the exam must be passed for a certificate; passed: attendees with a passed attempt. */
export type ExamGate = { required: boolean; passed: Set<string> };

let examTableSeen = false;

/**
 * Whether migration 0015 has created the exam tables. Asked with to_regclass rather than by
 * catching the error, because this runs inside check-in transactions, where a failed query would
 * abort the whole transaction. Once seen, the answer is remembered.
 */
async function examTableExists(db: DbRead) {
  if (examTableSeen) return true;
  const [row] = await db.select({ ok: sql<boolean>`to_regclass('public.dawrah_exam') is not null` }).from(sql`(select 1) as one`);
  examTableSeen = row?.ok === true;
  return examTableSeen;
}

/** The exam, or null when none is set up (or its tables don't exist yet: code deployed before the migration). */
export async function getExamRow(db: DbRead) {
  if (!(await examTableExists(db))) return null;
  const [exam] = await db.select().from(dawrahExam).where(eq(dawrahExam.id, 1));
  return exam ?? null;
}

/** The exam gate for the given attendees (or everyone). No exam, or not required: nobody is held back. */
export async function loadExamGate(db: DbRead, attendeeIds?: string[]): Promise<ExamGate> {
  const exam = await getExamRow(db);
  if (!exam || !exam.requiredForCertificate) return { required: false, passed: new Set() };
  if (attendeeIds && attendeeIds.length === 0) return { required: true, passed: new Set() };
  const rows = await db
    .select({ attendeeId: dawrahExamAttempts.attendeeId })
    .from(dawrahExamAttempts)
    .where(
      attendeeIds
        ? and(eq(dawrahExamAttempts.passed, true), inArray(dawrahExamAttempts.attendeeId, attendeeIds))
        : eq(dawrahExamAttempts.passed, true),
    );
  return { required: true, passed: new Set(rows.map((r) => r.attendeeId)) };
}

export const examGateAllows = (gate: ExamGate, attendeeId: string) => !gate.required || gate.passed.has(attendeeId);

export type AttendeeExamStatus = {
  required: boolean;
  status: "not_taken" | "in_progress" | "submitted";
  passed: boolean | null;
  score: number | null;
  total: number | null;
  percent: number | null;
  passPercent: number;
};

/** The attendee's exam, for their attendance progress. null when no exam is set up. */
export async function getAttendeeExamStatus(db: DbRead, attendeeId: string): Promise<AttendeeExamStatus | null> {
  const exam = await getExamRow(db);
  if (!exam) return null;
  const [attempt] = await db.select().from(dawrahExamAttempts).where(eq(dawrahExamAttempts.attendeeId, attendeeId));
  const submitted = Boolean(attempt?.submittedAt);
  return {
    required: exam.requiredForCertificate,
    status: !attempt ? "not_taken" : submitted ? "submitted" : "in_progress",
    passed: submitted ? attempt!.passed : null,
    score: submitted ? attempt!.score : null,
    total: submitted ? attempt!.total : null,
    percent: submitted ? examPercent(attempt!.score ?? 0, attempt!.total ?? 0) : null,
    passPercent: exam.passPercent,
  };
}
