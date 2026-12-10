import { asc, eq, sql } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { AuditAction, writeAudit } from "../auth/audit";
import { requireRole } from "../auth/guards";
import { consume, limiterKey, policies, type Policy } from "../auth/rate-limit";
import type { TurnstileVerifier } from "../auth/turnstile";
import { csvCell, parseCsv } from "../dawrah/csv";
import {
  attemptQuestions,
  attemptTokenMatches,
  finalizeAttempt,
  finalizeOverdueAttempts,
  getExamQuestions,
  isOverdue,
  keepOwnAnswers,
  rescoreAllAttempts,
  startOrResumeAttempt,
  toExamResult,
  type ExamRow,
} from "../dawrah/exam";
import { getExamRow } from "../dawrah/exam-status";
import { resyncAllDawrahCertificates, syncDawrahCertificate } from "../dawrah/service";
import type { Database } from "../db";
import { dawrahAttendees, dawrahExam, dawrahExamAttempts, dawrahExamQuestions } from "../db/schema";
import {
  DAWRAH_EXAM_DEFAULTS,
  DAWRAH_EXAM_GRACE_MS,
  DAWRAH_EXAM_MAX_QUESTIONS,
  ExamCsvError,
  dawrahExamAttemptSchema,
  dawrahExamQuestionPatchSchema,
  dawrahExamQuestionSchema,
  dawrahExamResultSchema,
  dawrahExamSettingsSchema,
  dawrahExamStartSchema,
  examPercent,
  parseExamQuestionRows,
} from "../domain/dawrah-exam";
import type { Env } from "../env";
import { AppError, parseInput } from "../lib/errors";
import { DAWRAH_ADMIN_ROLES, codesMatch } from "./dawrah";

// The Dawrah exam (CBT). Public: start/resume, autosave, submit, result. Staff: settings,
// questions (CSV or one at a time), results, and resetting one student's attempt.

const startBody = dawrahExamStartSchema.extend({ turnstileToken: z.string().max(2048).optional() });
const resultBody = dawrahExamResultSchema.extend({ turnstileToken: z.string().max(2048).optional() });
const questionsCsvBody = z.object({ csvText: z.string().min(1, "Paste or choose a CSV file.").max(500_000, "The file is too large.") });
const idParams = z.object({ id: z.uuid() });
const attendeeParams = z.object({ attendeeId: z.uuid() });

const examNotFound = () => new AppError(404, "dawrah_exam_not_found", "The Dawrah exam hasn't been set up yet.");
const examStarted = () =>
  new AppError(409, "dawrah_exam_started", "Students have already started the exam. Reset their attempts first, or fix answers question by question.");
const tokenInvalid = () => new AppError(403, "invalid_exam_token", "This exam session has ended on this device. Start again with your Gmail and the exam code to continue.");

function publicExam(exam: ExamRow, questionCount: number) {
  return {
    title: exam.title,
    durationMinutes: exam.durationMinutes,
    questionCount,
    passPercent: exam.passPercent,
    isOpen: exam.isOpen,
    answersReleased: exam.answersReleased,
    requiredForCertificate: exam.requiredForCertificate,
  };
}

function adminExam(exam: ExamRow) {
  return {
    title: exam.title,
    durationMinutes: exam.durationMinutes,
    passPercent: exam.passPercent,
    examCode: exam.examCode,
    isOpen: exam.isOpen,
    answersReleased: exam.answersReleased,
    requiredForCertificate: exam.requiredForCertificate,
    updatedAt: exam.updatedAt.toISOString(),
  };
}

const adminQuestion = (q: typeof dawrahExamQuestions.$inferSelect) => ({
  id: q.id,
  position: q.position,
  prompt: q.prompt,
  options: q.options,
  correctIndex: q.correctIndex,
});

async function attendeeByEmail(db: Pick<Database, "select">, email: string) {
  const [attendee] = await db.select().from(dawrahAttendees).where(eq(dawrahAttendees.email, email));
  if (!attendee) {
    throw new AppError(
      404,
      "dawrah_attendee_not_found",
      "We couldn't find Dawrah attendance for that Gmail. Use the same Gmail you used for Dawrah attendance.",
    );
  }
  return attendee;
}

async function hasAttempts(db: Pick<Database, "select">) {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(dawrahExamAttempts);
  return (row?.n ?? 0) > 0;
}

export function dawrahExamRoutes(deps: { env: Env; db: Database; verifyTurnstile: TurnstileVerifier; now?: () => Date }): FastifyPluginAsync {
  const { env, db, verifyTurnstile } = deps;
  const now = deps.now ?? (() => new Date());
  const key = (bucket: string, subject: string) => limiterKey(env.AUDIT_HMAC_SECRET, bucket, subject);
  async function limit(entries: Array<{ key: string; policy: Policy }>) {
    const res = await consume(db, entries, now());
    if (!res.allowed) throw new AppError(429, "rate_limited", "Too many attempts. Please wait a little before trying again.", res.retryAfterSec);
  }

  /** The attempt behind attemptId, if the token is its current one. */
  async function ownAttempt(attemptId: string, token: string) {
    const [attempt] = await db.select().from(dawrahExamAttempts).where(eq(dawrahExamAttempts.id, attemptId));
    if (!attempt || !attemptTokenMatches(attempt.tokenHash, token)) throw tokenInvalid();
    return attempt;
  }

  return async (app) => {
    app.get("/api/dawrah/exam", async () => {
      const exam = await getExamRow(db);
      if (!exam) return { exam: null };
      const questions = await getExamQuestions(db);
      return { exam: publicExam(exam, questions.length) };
    });

    app.post("/api/dawrah/exam/start", async (request) => {
      const body = parseInput(startBody, request.body);
      await limit([
        { key: key("dawrah:exam:start:ip", request.clientIp), policy: policies.dawrahExamStartIp },
        { key: key("dawrah:exam:start:email", body.email), policy: policies.dawrahExamStartEmail },
      ]);
      await verifyTurnstile(body.turnstileToken, request.clientIp);

      const exam = await getExamRow(db);
      if (!exam) throw examNotFound();
      const attendee = await attendeeByEmail(db, body.email);
      const timestamp = now();

      const outcome = await db.transaction(async (tx) => {
        const [existing] = await tx.select().from(dawrahExamAttempts).where(eq(dawrahExamAttempts.attendeeId, attendee.id));
        // Finished attempts can always be looked at; starting or resuming needs the exam open and the code.
        if (!existing?.submittedAt) {
          if (!exam.isOpen || !exam.examCode) throw new AppError(409, "dawrah_exam_closed", "The exam isn't open right now.");
          if (!codesMatch(exam.examCode, body.examCode)) {
            throw new AppError(403, "invalid_exam_code", "That exam code is incorrect. Please confirm the code announced in the hall.");
          }
        }
        return startOrResumeAttempt(tx, exam, attendee.id, timestamp);
      });

      const { attempt, questions, token } = outcome;
      if (attempt.submittedAt || !token) {
        return { status: "submitted" as const, result: toExamResult(exam, attempt, attendee.officialName, questions) };
      }
      return {
        status: "in_progress" as const,
        attempt: {
          id: attempt.id,
          token,
          officialName: attendee.officialName,
          startedAt: attempt.startedAt.toISOString(),
          deadlineAt: attempt.deadlineAt.toISOString(),
          serverNow: timestamp.toISOString(),
          questions: attemptQuestions(attempt, questions),
          answers: attempt.answers,
        },
      };
    });

    app.post("/api/dawrah/exam/save", async (request) => {
      const body = parseInput(dawrahExamAttemptSchema, request.body);
      await limit([{ key: key("dawrah:exam:save", body.attemptId), policy: policies.dawrahExamSaveAttempt }]);
      const attempt = await ownAttempt(body.attemptId, body.token);
      if (attempt.submittedAt) throw new AppError(409, "dawrah_exam_submitted", "This exam has already been submitted.");
      const timestamp = now();
      if (timestamp.getTime() > attempt.deadlineAt.getTime() + DAWRAH_EXAM_GRACE_MS) {
        throw new AppError(409, "dawrah_exam_time_up", "Time is up for this exam.");
      }
      const questions = await getExamQuestions(db);
      await db
        .update(dawrahExamAttempts)
        .set({ answers: keepOwnAnswers(attempt, questions, body.answers), updatedAt: timestamp })
        .where(eq(dawrahExamAttempts.id, attempt.id));
      return { savedAt: timestamp.toISOString() };
    });

    app.post("/api/dawrah/exam/submit", async (request) => {
      const body = parseInput(dawrahExamAttemptSchema, request.body);
      await limit([{ key: key("dawrah:exam:submit", body.attemptId), policy: policies.dawrahExamSubmitAttempt }]);
      await ownAttempt(body.attemptId, body.token);
      const timestamp = now();

      const { exam, attempt, questions, officialName } = await db.transaction(async (tx) => {
        const exam = await getExamRow(tx);
        if (!exam) throw examNotFound();
        const [current] = await tx.select().from(dawrahExamAttempts).where(eq(dawrahExamAttempts.id, body.attemptId)).for("update");
        const questions = await getExamQuestions(tx);
        const [attendee] = await tx.select().from(dawrahAttendees).where(eq(dawrahAttendees.id, current!.attendeeId));
        if (current!.submittedAt) return { exam, attempt: current!, questions, officialName: attendee!.officialName };
        // Too late: what was saved in time counts, not what was sent now.
        const answers = isOverdue(current!, timestamp) ? current!.answers : body.answers;
        const closed = await finalizeAttempt(tx, exam, current!, questions, answers, timestamp);
        return { exam, attempt: closed, questions, officialName: attendee!.officialName };
      });
      return { status: "submitted" as const, result: toExamResult(exam, attempt, officialName, questions) };
    });

    app.post("/api/dawrah/exam/result", async (request) => {
      const body = parseInput(resultBody, request.body);
      await limit([{ key: key("dawrah:exam:result:ip", request.clientIp), policy: policies.dawrahExamResultIp }]);
      await verifyTurnstile(body.turnstileToken, request.clientIp);

      const exam = await getExamRow(db);
      if (!exam) throw examNotFound();
      const attendee = await attendeeByEmail(db, body.email);
      await finalizeOverdueAttempts(db, now());
      const [attempt] = await db.select().from(dawrahExamAttempts).where(eq(dawrahExamAttempts.attendeeId, attendee.id));
      if (!attempt) return { result: null, inProgress: false };
      if (!attempt.submittedAt) return { result: null, inProgress: true };
      const questions = await getExamQuestions(db);
      return { result: toExamResult(exam, attempt, attendee.officialName, questions), inProgress: false };
    });
  };
}

export function dawrahExamAdminRoutes(deps: { auditSecret: string; db: Database; now?: () => Date }): FastifyPluginAsync {
  const { auditSecret, db } = deps;
  const now = deps.now ?? (() => new Date());
  const guard = { preHandler: requireRole(...DAWRAH_ADMIN_ROLES) };

  async function requireExam(tx: Pick<Database, "select">) {
    const exam = await getExamRow(tx);
    if (!exam) throw examNotFound();
    return exam;
  }

  return async (app) => {
    app.get("/api/admin/dawrah/exam", guard, async () => {
      await finalizeOverdueAttempts(db, now());
      const exam = await getExamRow(db);
      const [questions, attempts] = await Promise.all([
        getExamQuestions(db),
        db
          .select({
            attendeeId: dawrahExamAttempts.attendeeId,
            officialName: dawrahAttendees.officialName,
            email: dawrahAttendees.email,
            startedAt: dawrahExamAttempts.startedAt,
            deadlineAt: dawrahExamAttempts.deadlineAt,
            submittedAt: dawrahExamAttempts.submittedAt,
            score: dawrahExamAttempts.score,
            total: dawrahExamAttempts.total,
            passed: dawrahExamAttempts.passed,
          })
          .from(dawrahExamAttempts)
          .innerJoin(dawrahAttendees, eq(dawrahAttendees.id, dawrahExamAttempts.attendeeId))
          .orderBy(asc(dawrahAttendees.officialName)),
      ]);
      return {
        exam: exam ? adminExam(exam) : null,
        questions: questions.map(adminQuestion),
        attempts: attempts.map((a) => ({
          attendeeId: a.attendeeId,
          officialName: a.officialName,
          email: a.email,
          startedAt: a.startedAt.toISOString(),
          deadlineAt: a.deadlineAt.toISOString(),
          submittedAt: a.submittedAt?.toISOString() ?? null,
          score: a.score,
          total: a.total,
          percent: a.submittedAt ? examPercent(a.score ?? 0, a.total ?? 0) : null,
          passed: a.submittedAt ? a.passed : null,
        })),
        stats: {
          started: attempts.length,
          submitted: attempts.filter((a) => a.submittedAt).length,
          passed: attempts.filter((a) => a.submittedAt && a.passed).length,
        },
      };
    });

    app.patch("/api/admin/dawrah/exam", guard, async (request) => {
      const body = parseInput(dawrahExamSettingsSchema, request.body);
      const timestamp = now();

      const exam = await db.transaction(async (tx) => {
        const [existing] = await tx.select().from(dawrahExam).where(eq(dawrahExam.id, 1)).for("update");
        const next = {
          title: body.title ?? existing?.title ?? DAWRAH_EXAM_DEFAULTS.title,
          durationMinutes: body.durationMinutes ?? existing?.durationMinutes ?? DAWRAH_EXAM_DEFAULTS.durationMinutes,
          passPercent: body.passPercent ?? existing?.passPercent ?? DAWRAH_EXAM_DEFAULTS.passPercent,
          examCode: body.examCode === undefined ? (existing?.examCode ?? null) : body.examCode,
          isOpen: body.isOpen ?? existing?.isOpen ?? false,
          answersReleased: body.answersReleased ?? existing?.answersReleased ?? false,
          requiredForCertificate: body.requiredForCertificate ?? existing?.requiredForCertificate ?? true,
        };
        if (next.isOpen && !next.examCode) {
          throw new AppError(400, "exam_code_required", "Set an exam code before opening the exam.");
        }
        if (next.isOpen && (await getExamQuestions(tx)).length === 0) {
          throw new AppError(409, "dawrah_exam_no_questions", "Add the questions before opening the exam.");
        }

        const [row] = await tx
          .insert(dawrahExam)
          .values({ id: 1, ...next })
          .onConflictDoUpdate({ target: dawrahExam.id, set: { ...next, updatedAt: timestamp } })
          .returning();

        // Who qualifies for a certificate can change: a new exam, the pass mark, or the requirement.
        if (!existing || existing.passPercent !== row!.passPercent) {
          await rescoreAllAttempts(tx, row!, timestamp);
        } else if (existing.requiredForCertificate !== row!.requiredForCertificate) {
          await resyncAllDawrahCertificates(tx, timestamp);
        }

        await writeAudit(tx, auditSecret, request.clientIp, {
          actorMemberId: request.auth!.memberId,
          action: AuditAction.dawrahExamUpdated,
          targetType: "dawrah_exam",
          detail: { ...next, examCode: next.examCode ? "set" : null, created: !existing },
        });
        return row!;
      });
      return { exam: adminExam(exam) };
    });

    app.put("/api/admin/dawrah/exam/questions", { ...guard, bodyLimit: 1024 * 1024 }, async (request) => {
      const { csvText } = parseInput(questionsCsvBody, request.body);
      let parsed: ReturnType<typeof parseExamQuestionRows>;
      try {
        parsed = parseExamQuestionRows(parseCsv(csvText));
      } catch (err) {
        if (err instanceof ExamCsvError) throw new AppError(400, "invalid_exam_csv", err.message);
        throw err;
      }

      await db.transaction(async (tx) => {
        await requireExam(tx);
        if (await hasAttempts(tx)) throw examStarted();
        if (parsed.questions.length === 0) return;
        await tx.delete(dawrahExamQuestions);
        await tx.insert(dawrahExamQuestions).values(parsed.questions.map((q, i) => ({ ...q, position: i + 1 })));
        await writeAudit(tx, auditSecret, request.clientIp, {
          actorMemberId: request.auth!.memberId,
          action: AuditAction.dawrahExamQuestionsReplaced,
          targetType: "dawrah_exam",
          detail: { imported: parsed.questions.length, skipped: parsed.skipped.length },
        });
      });
      return { imported: parsed.questions.length, skipped: parsed.skipped };
    });

    app.post("/api/admin/dawrah/exam/questions", guard, async (request) => {
      const body = parseInput(dawrahExamQuestionSchema, request.body);
      const timestamp = now();
      const question = await db.transaction(async (tx) => {
        await requireExam(tx);
        if (await hasAttempts(tx)) throw examStarted();
        const [last] = await tx.select({ max: sql<number | null>`max(${dawrahExamQuestions.position})::int` }).from(dawrahExamQuestions);
        const count = (await getExamQuestions(tx)).length;
        if (count >= DAWRAH_EXAM_MAX_QUESTIONS) {
          throw new AppError(409, "dawrah_exam_too_many_questions", `The exam can have at most ${DAWRAH_EXAM_MAX_QUESTIONS} questions.`);
        }
        const [row] = await tx
          .insert(dawrahExamQuestions)
          .values({ ...body, position: (last?.max ?? 0) + 1, updatedAt: timestamp })
          .returning();
        await writeAudit(tx, auditSecret, request.clientIp, {
          actorMemberId: request.auth!.memberId,
          action: AuditAction.dawrahExamQuestionsReplaced,
          targetType: "dawrah_exam_question",
          targetId: row!.id,
          detail: { added: true },
        });
        return row!;
      });
      return { question: adminQuestion(question) };
    });

    app.patch("/api/admin/dawrah/exam/questions/:id", guard, async (request) => {
      const { id } = parseInput(idParams, request.params);
      const body = parseInput(dawrahExamQuestionPatchSchema, request.body);
      const timestamp = now();

      const out = await db.transaction(async (tx) => {
        const exam = await requireExam(tx);
        const [existing] = await tx.select().from(dawrahExamQuestions).where(eq(dawrahExamQuestions.id, id)).for("update");
        if (!existing) throw new AppError(404, "not_found", "That question doesn't exist any more.");
        const options = body.options ?? existing.options;
        const correctIndex = body.correctIndex ?? existing.correctIndex;
        if (correctIndex >= options.length) {
          throw new AppError(400, "invalid_correct_option", "Mark one of the options as correct.");
        }
        const started = await hasAttempts(tx);
        // Students' saved choices are option positions, so the set of positions must stay.
        if (started && options.length !== existing.options.length) {
          throw new AppError(409, "dawrah_exam_options_locked", "Students have started, so the number of options can't change. You can still fix the wording or the correct answer.");
        }
        const [row] = await tx
          .update(dawrahExamQuestions)
          .set({ prompt: body.prompt ?? existing.prompt, options, correctIndex, updatedAt: timestamp })
          .where(eq(dawrahExamQuestions.id, id))
          .returning();
        const rescored = correctIndex !== existing.correctIndex && started ? await rescoreAllAttempts(tx, exam, timestamp) : 0;
        await writeAudit(tx, auditSecret, request.clientIp, {
          actorMemberId: request.auth!.memberId,
          action: AuditAction.dawrahExamAnswerChanged,
          targetType: "dawrah_exam_question",
          targetId: id,
          detail: { answerChanged: correctIndex !== existing.correctIndex, rescored },
        });
        return { question: row!, rescored };
      });
      return { question: adminQuestion(out.question), rescored: out.rescored };
    });

    app.delete("/api/admin/dawrah/exam/questions/:id", guard, async (request) => {
      const { id } = parseInput(idParams, request.params);
      await db.transaction(async (tx) => {
        await requireExam(tx);
        if (await hasAttempts(tx)) throw examStarted();
        const [row] = await tx.delete(dawrahExamQuestions).where(eq(dawrahExamQuestions.id, id)).returning({ id: dawrahExamQuestions.id });
        if (!row) throw new AppError(404, "not_found", "That question doesn't exist any more.");
        await writeAudit(tx, auditSecret, request.clientIp, {
          actorMemberId: request.auth!.memberId,
          action: AuditAction.dawrahExamQuestionsReplaced,
          targetType: "dawrah_exam_question",
          targetId: id,
          detail: { deleted: true },
        });
      });
      return { status: "deleted" };
    });

    app.delete("/api/admin/dawrah/exam/attempts/:attendeeId", guard, async (request) => {
      const { attendeeId } = parseInput(attendeeParams, request.params);
      const timestamp = now();
      await db.transaction(async (tx) => {
        const [row] = await tx.delete(dawrahExamAttempts).where(eq(dawrahExamAttempts.attendeeId, attendeeId)).returning({ id: dawrahExamAttempts.id });
        if (!row) throw new AppError(404, "not_found", "That student has no exam attempt.");
        const [attendee] = await tx.select().from(dawrahAttendees).where(eq(dawrahAttendees.id, attendeeId));
        if (attendee) await syncDawrahCertificate(tx, attendeeId, attendee.officialName, timestamp);
        await writeAudit(tx, auditSecret, request.clientIp, {
          actorMemberId: request.auth!.memberId,
          action: AuditAction.dawrahExamAttemptReset,
          targetType: "dawrah_attendee",
          targetId: attendeeId,
        });
      });
      return { status: "reset" };
    });

    app.get("/api/admin/dawrah/exam/results.csv", guard, async (_request, reply) => {
      await finalizeOverdueAttempts(db, now());
      const rows = await db
        .select({
          officialName: dawrahAttendees.officialName,
          email: dawrahAttendees.email,
          startedAt: dawrahExamAttempts.startedAt,
          submittedAt: dawrahExamAttempts.submittedAt,
          score: dawrahExamAttempts.score,
          total: dawrahExamAttempts.total,
          passed: dawrahExamAttempts.passed,
        })
        .from(dawrahExamAttempts)
        .innerJoin(dawrahAttendees, eq(dawrahAttendees.id, dawrahExamAttempts.attendeeId))
        .orderBy(asc(dawrahAttendees.officialName));
      const lines = [["Name", "Email", "Score", "Total", "Percent", "Passed", "Started", "Submitted"].join(",")];
      for (const r of rows) {
        const done = r.submittedAt !== null;
        lines.push(
          [
            csvCell(r.officialName),
            csvCell(r.email),
            done ? String(r.score) : "",
            done ? String(r.total) : "",
            done ? String(examPercent(r.score ?? 0, r.total ?? 0)) : "",
            done ? (r.passed ? "Yes" : "No") : "In progress",
            r.startedAt.toISOString(),
            r.submittedAt?.toISOString() ?? "",
          ].join(","),
        );
      }
      void reply.header("content-type", "text/csv; charset=utf-8");
      void reply.header("content-disposition", 'attachment; filename="dawrah-exam-results.csv"');
      void reply.header("cache-control", "no-store");
      return `\uFEFF${lines.join("\r\n")}\r\n`;
    });
  };
}
