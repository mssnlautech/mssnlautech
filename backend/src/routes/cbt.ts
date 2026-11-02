import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { requireVerifiedMember } from "../auth/guards";
import type { Database } from "../db";
import { cbtAnswerKeys, cbtAttemptAnswers, cbtAttempts, cbtQuestions, cbtTests } from "../db/schema";
import { drawRandom, isCorrect, saveProgressSchema, seededShuffle, SUBMIT_GRACE_MS, submitSchema } from "../domain/cbt";
import { uniqueViolation } from "../lib/db-errors";
import { AppError, parseInput } from "../lib/errors";

type Tx = Pick<Database, "select" | "insert" | "update">;
type Test = typeof cbtTests.$inferSelect;
type Attempt = typeof cbtAttempts.$inferSelect;
type SubmitReason = "manual" | "time" | "tabs";

const slugParam = z.object({ slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Invalid test.").max(80) });
const attemptParam = z.object({ id: z.uuid("Invalid attempt.") });

const notFound = () => new AppError(404, "not_found", "Not found.");

/** Subjects covered by each test's bank, for the test list. */
async function subjectsByTest(db: Pick<Database, "select">, testIds: string[]) {
  if (testIds.length === 0) return new Map<string, string[]>();
  const rows = await db
    .select({ testId: cbtQuestions.testId, subjects: sql<string[]>`array_agg(distinct ${cbtQuestions.subject} order by ${cbtQuestions.subject})` })
    .from(cbtQuestions)
    .where(inArray(cbtQuestions.testId, testIds))
    .groupBy(cbtQuestions.testId);
  return new Map(rows.map((r) => [r.testId, r.subjects]));
}

/** Matches CbtTestSummary in frontend/lib/cbt/types.ts; the slug is the public id. */
const toSummary = (t: Test, subjects: string[]) => ({
  id: t.slug,
  kind: t.kind,
  title: t.title,
  courseCode: t.courseCode ?? undefined,
  description: t.description,
  opensAt: t.opensAt?.toISOString() ?? null,
  closesAt: t.closesAt?.toISOString() ?? null,
  durationMinutes: t.durationMinutes,
  questionCount: t.questionCount,
  singleAttempt: t.singleAttempt,
  subjects,
});

/** Answers and explanations stay hidden until a timed, single-attempt test closes, so early finishers can't pass them on. */
const reviewAvailableAt = (t: Test): Date | null => (t.singleAttempt && t.closesAt ? t.closesAt : null);

/** The attempt's questions joined with their keys, in the order they were drawn. Only the grader and results read keys. */
function loadSheet(tx: Pick<Database, "select">, attemptId: string) {
  return tx
    .select({
      questionId: cbtAttemptAnswers.questionId,
      position: cbtAttemptAnswers.position,
      answer: cbtAttemptAnswers.answer,
      isCorrect: cbtAttemptAnswers.isCorrect,
      subject: cbtQuestions.subject,
      type: cbtQuestions.type,
      prompt: cbtQuestions.prompt,
      options: cbtQuestions.options,
      accepted: cbtAnswerKeys.acceptedAnswers,
      explanation: cbtAnswerKeys.explanation,
    })
    .from(cbtAttemptAnswers)
    .innerJoin(cbtQuestions, eq(cbtQuestions.id, cbtAttemptAnswers.questionId))
    .leftJoin(cbtAnswerKeys, eq(cbtAnswerKeys.questionId, cbtQuestions.id))
    .where(eq(cbtAttemptAnswers.attemptId, attemptId))
    .orderBy(asc(cbtAttemptAnswers.position));
}

type Sheet = Awaited<ReturnType<typeof loadSheet>>;

/** What the browser gets while answering: no keys, options in this attempt's own order. */
const toClientQuestions = (attemptId: string, sheet: Sheet) =>
  sheet.map((q) => ({
    id: q.questionId,
    subject: q.subject,
    type: q.type,
    prompt: q.prompt,
    ...(q.options ? { options: seededShuffle(q.options, `${attemptId}:${q.questionId}`) } : {}),
  }));

const savedAnswers = (sheet: Sheet) =>
  Object.fromEntries(sheet.filter((q) => q.answer !== null).map((q) => [q.questionId, q.answer!]));

/**
 * Grades the attempt from its stored question list and closes it. `answers` (from the final
 * submit) overrides saved answers, but only for questions in this attempt.
 */
async function finalize(tx: Tx, attempt: Attempt, opts: { answers?: Record<string, string>; tabSwitches?: number; reason: SubmitReason; at: Date }) {
  const sheet = await loadSheet(tx, attempt.id);
  const graded = sheet.map((q) => {
    const sent = opts.answers?.[q.questionId];
    const given = (sent !== undefined ? sent : q.answer)?.trim() || null;
    return { ...q, answer: given, isCorrect: isCorrect(q.type, given, q.accepted ?? []) };
  });
  for (const q of graded) {
    await tx
      .update(cbtAttemptAnswers)
      .set({ answer: q.answer, isCorrect: q.isCorrect })
      .where(and(eq(cbtAttemptAnswers.attemptId, attempt.id), eq(cbtAttemptAnswers.questionId, q.questionId)));
  }
  const [closed] = await tx
    .update(cbtAttempts)
    .set({
      status: "submitted",
      submittedAt: opts.at,
      submitReason: opts.reason,
      scoreCorrect: graded.filter((q) => q.isCorrect).length,
      scoreTotal: graded.length,
      tabSwitches: Math.max(attempt.tabSwitches, opts.tabSwitches ?? 0),
    })
    .where(eq(cbtAttempts.id, attempt.id))
    .returning();
  return { attempt: closed!, sheet: graded };
}

/** An attempt past its deadline (plus grace) is closed with whatever was saved, as if time ran out. */
const isOverdue = (a: Attempt, now: Date) => a.status === "in_progress" && now.getTime() > a.expiresAt.getTime() + SUBMIT_GRACE_MS;

/** Matches CbtResult in frontend/lib/cbt/types.ts, plus attemptId and when a hidden review opens. */
function toResult(test: Test, attempt: Attempt, sheet: Sheet, now: Date) {
  const opensAt = reviewAvailableAt(test);
  const showReview = !opensAt || now >= opensAt;
  const optionText = (q: Sheet[number], id: string | null | undefined) => q.options?.find((o) => o.id === id)?.text ?? null;
  const review = sheet.map((q) => ({
    id: q.questionId,
    subject: q.subject,
    prompt: q.prompt,
    yourAnswer: q.type === "mcq" ? optionText(q, q.answer) : q.answer,
    correctAnswer: (q.type === "mcq" ? optionText(q, q.accepted?.[0]) : q.accepted?.[0]) ?? "",
    isCorrect: q.isCorrect === true,
    explanation: q.explanation ?? "",
  }));
  const subjects = [...new Set(sheet.map((q) => q.subject))];
  const correct = attempt.scoreCorrect ?? 0;
  const total = attempt.scoreTotal ?? sheet.length;
  return {
    attemptId: attempt.id,
    testId: test.slug,
    correct,
    total,
    percent: total ? Math.round((correct / total) * 100) : 0,
    perSubject: subjects.map((subject) => {
      const items = review.filter((r) => r.subject === subject);
      return { subject, correct: items.filter((r) => r.isCorrect).length, total: items.length };
    }),
    review: showReview ? review : [],
    reviewAvailableAt: showReview ? null : opensAt!.toISOString(),
    tabSwitches: attempt.tabSwitches,
    elapsedSeconds: Math.max(0, Math.round(((attempt.submittedAt ?? now).getTime() - attempt.startedAt.getTime()) / 1000)),
    reason: attempt.submitReason ?? "time",
  };
}

const inProgressView = (test: Test, attempt: Attempt, sheet: Sheet) => ({
  attempt: {
    id: attempt.id,
    testId: test.slug,
    status: attempt.status,
    startedAt: attempt.startedAt.toISOString(),
    expiresAt: attempt.expiresAt.toISOString(),
    tabSwitches: attempt.tabSwitches,
  },
  questions: toClientQuestions(attempt.id, sheet),
  answers: savedAnswers(sheet),
});

export function cbtRoutes(opts: { db: Database }): FastifyPluginAsync {
  const { db } = opts;

  /** The caller's attempt and its test, locked for the rest of the transaction. */
  async function ownAttempt(tx: Pick<Database, "select">, memberId: string, attemptId: string) {
    const [row] = await tx
      .select({ attempt: cbtAttempts, test: cbtTests })
      .from(cbtAttempts)
      .innerJoin(cbtTests, eq(cbtTests.id, cbtAttempts.testId))
      .where(and(eq(cbtAttempts.id, attemptId), eq(cbtAttempts.memberId, memberId)))
      .for("update", { of: cbtAttempts });
    if (!row) throw notFound();
    return row;
  }

  return async (app) => {
    // Everything here is for confirmed members only.
    app.addHook("preHandler", requireVerifiedMember);

    // Published tests, soonest first, practice tests (no opening time) last.
    app.get("/api/cbt/tests", async () => {
      const tests = await db
        .select()
        .from(cbtTests)
        .where(eq(cbtTests.isPublished, true))
        .orderBy(sql`${cbtTests.opensAt} asc nulls last`, asc(cbtTests.title));
      const subjects = await subjectsByTest(db, tests.map((t) => t.id));
      return { tests: tests.map((t) => toSummary(t, subjects.get(t.id) ?? [])) };
    });

    app.get("/api/cbt/tests/:slug", async (request) => {
      const { slug } = parseInput(slugParam, request.params);
      const [test] = await db.select().from(cbtTests).where(and(eq(cbtTests.slug, slug), eq(cbtTests.isPublished, true)));
      if (!test) throw notFound();
      const subjects = await subjectsByTest(db, [test.id]);
      return { test: toSummary(test, subjects.get(test.id) ?? []) };
    });

    // Start an attempt, or resume the one already running. The deadline is fixed here.
    app.post("/api/cbt/tests/:slug/attempts", async (request, reply) => {
      const me = request.auth!;
      const { slug } = parseInput(slugParam, request.params);

      try {
        const out = await db.transaction(async (tx) => {
          const now = new Date();
          const [test] = await tx.select().from(cbtTests).where(and(eq(cbtTests.slug, slug), eq(cbtTests.isPublished, true)));
          if (!test) throw notFound();

          const [open] = await tx
            .select()
            .from(cbtAttempts)
            .where(and(eq(cbtAttempts.memberId, me.memberId), eq(cbtAttempts.testId, test.id), eq(cbtAttempts.status, "in_progress")))
            .for("update");
          if (open && !isOverdue(open, now)) {
            return { resumed: true, body: inProgressView(test, open, await loadSheet(tx, open.id)) };
          }
          if (open) await finalize(tx, open, { reason: "time", at: open.expiresAt });

          if (test.opensAt && test.opensAt > now) throw new AppError(409, "test_not_open", "This test is not open yet.");
          if (test.closesAt && test.closesAt <= now) throw new AppError(409, "test_closed", "This test has closed.");

          if (test.singleAttempt) {
            const [used] = await tx
              .select({ id: cbtAttempts.id })
              .from(cbtAttempts)
              .where(and(eq(cbtAttempts.memberId, me.memberId), eq(cbtAttempts.testId, test.id)));
            if (used) throw new AppError(409, "attempt_used", "You have already taken this test.");
          }

          const bank = await tx.select({ id: cbtQuestions.id }).from(cbtQuestions).where(eq(cbtQuestions.testId, test.id));
          if (bank.length < test.questionCount) throw new AppError(409, "test_not_ready", "This test is not ready yet.");
          const drawn = drawRandom(bank, test.questionCount);

          // Never past the test's closing time, whatever the duration says.
          const fullTime = new Date(now.getTime() + test.durationMinutes * 60_000);
          const expiresAt = test.closesAt && test.closesAt < fullTime ? test.closesAt : fullTime;

          const [attempt] = await tx
            .insert(cbtAttempts)
            .values({ memberId: me.memberId, testId: test.id, singleAttempt: test.singleAttempt, startedAt: now, expiresAt })
            .returning();
          await tx.insert(cbtAttemptAnswers).values(drawn.map((q, i) => ({ attemptId: attempt!.id, questionId: q.id, position: i + 1 })));
          return { resumed: false, body: inProgressView(test, attempt!, await loadSheet(tx, attempt!.id)) };
        });
        return reply.status(out.resumed ? 200 : 201).send(out.body);
      } catch (err) {
        // Two starts at once: the partial unique indexes let only one through.
        const hit = uniqueViolation(err);
        if (hit === "cbt_attempts_one_open_key") throw new AppError(409, "attempt_in_progress", "This test is already running in another tab.");
        if (hit === "cbt_attempts_single_per_member_key") throw new AppError(409, "attempt_used", "You have already taken this test.");
        throw err;
      }
    });

    // The caller's attempts, newest first.
    app.get("/api/cbt/attempts", async (request) => {
      const rows = await db
        .select({ attempt: cbtAttempts, test: { slug: cbtTests.slug, title: cbtTests.title, kind: cbtTests.kind, courseCode: cbtTests.courseCode } })
        .from(cbtAttempts)
        .innerJoin(cbtTests, eq(cbtTests.id, cbtAttempts.testId))
        .where(eq(cbtAttempts.memberId, request.auth!.memberId))
        .orderBy(desc(cbtAttempts.startedAt))
        .limit(100);
      return {
        attempts: rows.map(({ attempt: a, test }) => ({
          id: a.id,
          testId: test.slug,
          title: test.title,
          kind: test.kind,
          courseCode: test.courseCode,
          status: a.status,
          startedAt: a.startedAt.toISOString(),
          submittedAt: a.submittedAt?.toISOString() ?? null,
          correct: a.scoreCorrect,
          total: a.scoreTotal,
        })),
      };
    });

    // One attempt: the questions while it runs, the result once it is over.
    app.get("/api/cbt/attempts/:id", async (request) => {
      const { id } = parseInput(attemptParam, request.params);
      return db.transaction(async (tx) => {
        const now = new Date();
        const own = await ownAttempt(tx, request.auth!.memberId, id);
        const { test } = own;
        let { attempt } = own;
        if (isOverdue(attempt, now)) ({ attempt } = await finalize(tx, attempt, { reason: "time", at: attempt.expiresAt }));
        const sheet = await loadSheet(tx, attempt.id);
        if (attempt.status === "in_progress") return inProgressView(test, attempt, sheet);
        return { result: toResult(test, attempt, sheet, now) };
      });
    });

    // Save answers as the member goes, so a dropped connection or a refresh loses nothing.
    app.put("/api/cbt/attempts/:id/answers", async (request) => {
      const { id } = parseInput(attemptParam, request.params);
      const input = parseInput(saveProgressSchema, request.body);
      return db.transaction(async (tx) => {
        const { attempt } = await ownAttempt(tx, request.auth!.memberId, id);
        if (attempt.status !== "in_progress" || new Date().getTime() > attempt.expiresAt.getTime() + SUBMIT_GRACE_MS) {
          throw new AppError(409, "attempt_closed", "Time is up for this attempt.");
        }
        // Only questions drawn for this attempt can be answered; anything else is ignored.
        for (const [questionId, answer] of Object.entries(input.answers)) {
          await tx
            .update(cbtAttemptAnswers)
            .set({ answer: answer.trim() || null })
            .where(and(eq(cbtAttemptAnswers.attemptId, attempt.id), eq(cbtAttemptAnswers.questionId, questionId)));
        }
        if (input.tabSwitches !== undefined && input.tabSwitches > attempt.tabSwitches) {
          await tx.update(cbtAttempts).set({ tabSwitches: input.tabSwitches }).where(eq(cbtAttempts.id, attempt.id));
        }
        return { status: "ok", expiresAt: attempt.expiresAt.toISOString() };
      });
    });

    // Hand in. Answers sent after the deadline (plus grace) are ignored: what was saved in time counts.
    app.post("/api/cbt/attempts/:id/submit", async (request) => {
      const { id } = parseInput(attemptParam, request.params);
      const input = parseInput(submitSchema, request.body);
      return db.transaction(async (tx) => {
        const now = new Date();
        const { attempt, test } = await ownAttempt(tx, request.auth!.memberId, id);
        if (attempt.status !== "in_progress") {
          // A repeated submit (double click, retry) gets the same result back.
          return { result: toResult(test, attempt, await loadSheet(tx, attempt.id), now) };
        }
        const late = isOverdue(attempt, now);
        const done = await finalize(tx, attempt, {
          answers: late ? undefined : input.answers,
          tabSwitches: input.tabSwitches,
          reason: late ? "time" : input.reason,
          at: late ? attempt.expiresAt : now,
        });
        return { result: toResult(test, done.attempt, done.sheet, now) };
      });
    });
  };
}
