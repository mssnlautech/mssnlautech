import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, asc, eq, isNotNull, isNull, lt } from "drizzle-orm";
import type { Database } from "../db";
import { dawrahAttendees, dawrahExamAttempts, dawrahExamQuestions } from "../db/schema";
import { drawRandom } from "../domain/cbt";
import { DAWRAH_EXAM_GRACE_MS, examPassed, examPercent, scoreAnswers } from "../domain/dawrah-exam";
import { getExamRow } from "./exam-status";
import { resyncAllDawrahCertificates, syncDawrahCertificate, type Tx } from "./service";

// The Dawrah exam (CBT) for attendees without accounts. See domain/dawrah-exam.ts for the rules.

type DbRead = Pick<Database, "select">;
export type ExamRow = NonNullable<Awaited<ReturnType<typeof getExamRow>>>;
export type ExamQuestionRow = typeof dawrahExamQuestions.$inferSelect;
export type ExamAttemptRow = typeof dawrahExamAttempts.$inferSelect;

export type ExamResult = {
  officialName: string;
  score: number;
  total: number;
  percent: number;
  passed: boolean;
  passPercent: number;
  submittedAt: string;
  answersReleased: boolean;
  review: null | Array<{ id: string; prompt: string; options: string[]; correctIndex: number; chosenIndex: number | null }>;
};

export const newAttemptToken = () => randomBytes(32).toString("base64url");
export const hashAttemptToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function attemptTokenMatches(hash: string, token: string) {
  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(hashAttemptToken(token), "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Past the deadline plus grace without a submit: closed with whatever was saved. */
export const isOverdue = (attempt: ExamAttemptRow, now: Date) =>
  attempt.submittedAt === null && now.getTime() > attempt.deadlineAt.getTime() + DAWRAH_EXAM_GRACE_MS;

export function getExamQuestions(db: DbRead) {
  return db.select().from(dawrahExamQuestions).orderBy(asc(dawrahExamQuestions.position));
}

/** Only answers to this attempt's questions, as valid option indexes. */
export function keepOwnAnswers(attempt: Pick<ExamAttemptRow, "questionOrder">, questions: ExamQuestionRow[], answers: Record<string, number>) {
  const own = new Set(attempt.questionOrder);
  const optionCount = new Map(questions.map((q) => [q.id, q.options.length]));
  const kept: Record<string, number> = {};
  for (const [id, choice] of Object.entries(answers)) {
    if (own.has(id) && choice < (optionCount.get(id) ?? 0)) kept[id] = choice;
  }
  return kept;
}

/** The attempt's questions in its own order, without answers. */
export function attemptQuestions(attempt: ExamAttemptRow, questions: ExamQuestionRow[]) {
  const byId = new Map(questions.map((q) => [q.id, q]));
  return attempt.questionOrder.flatMap((id) => {
    const q = byId.get(id);
    return q ? [{ id: q.id, prompt: q.prompt, options: q.options }] : [];
  });
}

export function toExamResult(exam: ExamRow, attempt: ExamAttemptRow, officialName: string, questions: ExamQuestionRow[]): ExamResult {
  const score = attempt.score ?? 0;
  const total = attempt.total ?? 0;
  const byId = new Map(questions.map((q) => [q.id, q]));
  return {
    officialName,
    score,
    total,
    percent: examPercent(score, total),
    passed: attempt.passed ?? false,
    passPercent: exam.passPercent,
    submittedAt: (attempt.submittedAt ?? attempt.deadlineAt).toISOString(),
    answersReleased: exam.answersReleased,
    review: exam.answersReleased
      ? attempt.questionOrder.flatMap((id) => {
          const q = byId.get(id);
          return q ? [{ id: q.id, prompt: q.prompt, options: q.options, correctIndex: q.correctIndex, chosenIndex: attempt.answers[id] ?? null }] : [];
        })
      : null,
  };
}

/** Starts the attendee's attempt (shuffled questions, deadline from now), or hands back their existing one. */
export async function startOrResumeAttempt(tx: Tx, exam: ExamRow, attendeeId: string, now: Date) {
  // One attempt per attendee: lock the attendee so two starts at once can't both create one.
  await tx.select({ id: dawrahAttendees.id }).from(dawrahAttendees).where(eq(dawrahAttendees.id, attendeeId)).for("update");
  const questions = await getExamQuestions(tx);
  const [existing] = await tx.select().from(dawrahExamAttempts).where(eq(dawrahExamAttempts.attendeeId, attendeeId));
  const token = newAttemptToken();

  if (existing) {
    if (existing.submittedAt) return { attempt: existing, questions, token: null };
    if (isOverdue(existing, now)) {
      const closed = await finalizeAttempt(tx, exam, existing, questions, existing.answers, now);
      return { attempt: closed, questions, token: null };
    }
    // Resume, on this device or another: a new token, and the old one stops working.
    const [resumed] = await tx
      .update(dawrahExamAttempts)
      .set({ tokenHash: hashAttemptToken(token), updatedAt: now })
      .where(eq(dawrahExamAttempts.id, existing.id))
      .returning();
    return { attempt: resumed!, questions, token };
  }

  const order = drawRandom(questions, questions.length).map((q) => q.id);
  const [created] = await tx
    .insert(dawrahExamAttempts)
    .values({
      attendeeId,
      tokenHash: hashAttemptToken(token),
      questionOrder: order,
      answers: {},
      startedAt: now,
      deadlineAt: new Date(now.getTime() + exam.durationMinutes * 60_000),
    })
    .returning();
  return { attempt: created!, questions, token };
}

/** Scores and closes an attempt with these answers, then re-checks the attendee's certificate. */
export async function finalizeAttempt(
  tx: Tx,
  exam: ExamRow,
  attempt: ExamAttemptRow,
  questions: ExamQuestionRow[],
  answers: Record<string, number>,
  now: Date,
): Promise<ExamAttemptRow> {
  const kept = keepOwnAnswers(attempt, questions, answers);
  const { score, total } = scoreAnswers(questions, kept);
  const [closed] = await tx
    .update(dawrahExamAttempts)
    .set({ answers: kept, submittedAt: now, score, total, passed: examPassed(score, total, exam.passPercent), updatedAt: now })
    .where(and(eq(dawrahExamAttempts.id, attempt.id), isNull(dawrahExamAttempts.submittedAt)))
    .returning();
  if (!closed) {
    // Submitted meanwhile (a double tap, or the timer and the button together): keep the first.
    const [current] = await tx.select().from(dawrahExamAttempts).where(eq(dawrahExamAttempts.id, attempt.id));
    return current!;
  }
  const [attendee] = await tx
    .select({ officialName: dawrahAttendees.officialName })
    .from(dawrahAttendees)
    .where(eq(dawrahAttendees.id, attempt.attendeeId));
  if (attendee) await syncDawrahCertificate(tx, attempt.attendeeId, attendee.officialName, now);
  return closed;
}

/** Closes every attempt whose time ran out without a submit, scoring what was saved. Returns how many. */
export async function finalizeOverdueAttempts(db: Database, now: Date) {
  const cutoff = new Date(now.getTime() - DAWRAH_EXAM_GRACE_MS);
  const overdue = await db
    .select({ id: dawrahExamAttempts.id })
    .from(dawrahExamAttempts)
    .where(and(isNull(dawrahExamAttempts.submittedAt), lt(dawrahExamAttempts.deadlineAt, cutoff)));
  if (overdue.length === 0) return 0;

  return db.transaction(async (tx) => {
    const exam = await getExamRow(tx);
    if (!exam) return 0;
    const questions = await getExamQuestions(tx);
    let closed = 0;
    for (const { id } of overdue) {
      const [attempt] = await tx.select().from(dawrahExamAttempts).where(eq(dawrahExamAttempts.id, id)).for("update");
      if (attempt && isOverdue(attempt, now)) {
        await finalizeAttempt(tx, exam, attempt, questions, attempt.answers, now);
        closed++;
      }
    }
    return closed;
  });
}

/**
 * Scores every submitted attempt again with the current answer key and pass mark, then re-checks
 * every certificate. Used when organisers fix an answer or change the pass mark.
 */
export async function rescoreAllAttempts(tx: Tx, exam: ExamRow, now: Date) {
  const questions = await getExamQuestions(tx);
  const submitted = await tx.select().from(dawrahExamAttempts).where(isNotNull(dawrahExamAttempts.submittedAt));
  for (const attempt of submitted) {
    const { score, total } = scoreAnswers(questions, keepOwnAnswers(attempt, questions, attempt.answers));
    const passed = examPassed(score, total, exam.passPercent);
    if (score !== attempt.score || total !== attempt.total || passed !== attempt.passed) {
      await tx.update(dawrahExamAttempts).set({ score, total, passed, updatedAt: now }).where(eq(dawrahExamAttempts.id, attempt.id));
    }
  }
  await resyncAllDawrahCertificates(tx, now);
  return submitted.length;
}
