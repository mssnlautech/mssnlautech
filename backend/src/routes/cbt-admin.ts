import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { AuditAction, writeAudit } from "../auth/audit";
import { requireRole } from "../auth/guards";
import type { Database } from "../db";
import { cbtAnswerKeys, cbtAttemptAnswers, cbtAttempts, cbtQuestions, cbtTests, members } from "../db/schema";
import {
  CBT_MANAGERS,
  CBT_STAFF_ROLES,
  canManage,
  createTestSchema,
  questionInputSchema,
  toStoredQuestion,
  updateTestSchema,
  type CbtKind,
} from "../domain/cbt";
import { uniqueViolation } from "../lib/db-errors";
import { AppError, parseInput } from "../lib/errors";

type Test = typeof cbtTests.$inferSelect;

const slugParam = z.object({ slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Invalid test.").max(80) });
const questionParam = z.object({ id: z.uuid("Invalid question.") });
const addQuestionsBody = z.object({ questions: z.array(questionInputSchema).min(1).max(200) });

const notFound = () => new AppError(404, "not_found", "Not found.");
const forbidden = () => new AppError(403, "forbidden", "You do not have access to this.");

const toAdminTest = (t: Test, bankSize: number, attempts: number) => ({
  id: t.slug,
  kind: t.kind,
  title: t.title,
  courseCode: t.courseCode,
  description: t.description,
  opensAt: t.opensAt?.toISOString() ?? null,
  closesAt: t.closesAt?.toISOString() ?? null,
  durationMinutes: t.durationMinutes,
  questionCount: t.questionCount,
  singleAttempt: t.singleAttempt,
  isPublished: t.isPublished,
  bankSize,
  attempts,
});

export function cbtAdminRoutes(opts: { auditSecret: string; db: Database }): FastifyPluginAsync {
  const { auditSecret, db } = opts;

  const bankSize = async (tx: Pick<Database, "select">, testId: string) => {
    const [row] = await tx.select({ n: sql<number>`count(*)::int` }).from(cbtQuestions).where(eq(cbtQuestions.testId, testId));
    return row?.n ?? 0;
  };

  /** The test, if the caller manages its kind. A test of the other kind looks the same as a missing one. */
  async function managedTest(tx: Pick<Database, "select">, roles: string[], slug: string, lock = false) {
    const q = tx.select().from(cbtTests).where(eq(cbtTests.slug, slug));
    const [test] = lock ? await q.for("update") : await q;
    if (!test || !canManage(roles, test.kind)) throw notFound();
    return test;
  }

  return async (app) => {
    app.addHook("preHandler", requireRole(...CBT_STAFF_ROLES));

    const audit = (tx: Pick<Database, "insert">, ip: string, actor: string, action: string, test: Test, detail: Record<string, string | number | boolean>) =>
      writeAudit(tx, auditSecret, ip, { actorMemberId: actor, action, targetType: "cbt_test", targetId: test.id, detail: { slug: test.slug, ...detail } });

    // Every test the caller manages, published or not, with bank size and attempt count.
    app.get("/api/admin/cbt/tests", async (request) => {
      const kinds = (Object.keys(CBT_MANAGERS) as CbtKind[]).filter((k) => canManage(request.auth!.roles, k));
      const tests = await db.select().from(cbtTests).where(inArray(cbtTests.kind, kinds)).orderBy(desc(cbtTests.createdAt));
      const ids = tests.map((t) => t.id);
      const [banks, attempts] = ids.length
        ? await Promise.all([
            db.select({ testId: cbtQuestions.testId, n: sql<number>`count(*)::int` }).from(cbtQuestions).where(inArray(cbtQuestions.testId, ids)).groupBy(cbtQuestions.testId),
            db.select({ testId: cbtAttempts.testId, n: sql<number>`count(*)::int` }).from(cbtAttempts).where(inArray(cbtAttempts.testId, ids)).groupBy(cbtAttempts.testId),
          ])
        : [[], []];
      const count = (rows: { testId: string; n: number }[], id: string) => rows.find((r) => r.testId === id)?.n ?? 0;
      return { tests: tests.map((t) => toAdminTest(t, count(banks, t.id), count(attempts, t.id))) };
    });

    // Create a test (unpublished). Questions are added next, then it is published.
    app.post("/api/admin/cbt/tests", async (request, reply) => {
      const actor = request.auth!;
      const input = parseInput(createTestSchema, request.body);
      if (!canManage(actor.roles, input.kind)) throw forbidden();
      try {
        const test = await db.transaction(async (tx) => {
          const [row] = await tx.insert(cbtTests).values({ ...input, singleAttempt: input.singleAttempt ?? false }).returning();
          await audit(tx, request.clientIp, actor.memberId, AuditAction.cbtTestSaved, row!, { change: "created" });
          return row!;
        });
        return reply.status(201).send({ test: toAdminTest(test, 0, 0) });
      } catch (err) {
        if (uniqueViolation(err) === "cbt_tests_slug_key") throw new AppError(409, "slug_taken", "A test with that id already exists.");
        throw err;
      }
    });

    // Edit details, or publish / unpublish. Publishing needs enough questions for one draw.
    app.patch("/api/admin/cbt/tests/:slug", async (request) => {
      const actor = request.auth!;
      const { slug } = parseInput(slugParam, request.params);
      const input = parseInput(updateTestSchema, request.body);
      try {
        return await db.transaction(async (tx) => {
          const current = await managedTest(tx, actor.roles, slug, true);
          const next = { ...current, ...Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) } as Test;
          if (next.opensAt && next.closesAt && next.closesAt <= next.opensAt) {
            throw new AppError(400, "invalid_window", "The closing time must be after the opening time.");
          }
          const size = await bankSize(tx, current.id);
          if (next.isPublished && size < next.questionCount) {
            throw new AppError(409, "bank_too_small", `Add at least ${next.questionCount} questions before publishing (there are ${size}).`);
          }
          const [row] = await tx.update(cbtTests).set(input).where(eq(cbtTests.id, current.id)).returning();
          await audit(tx, request.clientIp, actor.memberId, AuditAction.cbtTestSaved, row!, { change: Object.keys(input).sort().join(",") });
          const [attempts] = await tx.select({ n: sql<number>`count(*)::int` }).from(cbtAttempts).where(eq(cbtAttempts.testId, current.id));
          return { test: toAdminTest(row!, size, attempts?.n ?? 0) };
        });
      } catch (err) {
        if (uniqueViolation(err) === "cbt_attempts_single_per_member_key") {
          throw new AppError(409, "has_repeat_attempts", "Some members already took this test more than once, so it can't be single-attempt now.");
        }
        throw err;
      }
    });

    // The test with its whole bank, answer keys included. Staff only.
    app.get("/api/admin/cbt/tests/:slug", async (request) => {
      const { slug } = parseInput(slugParam, request.params);
      const test = await managedTest(db, request.auth!.roles, slug);
      const questions = await db
        .select({ q: cbtQuestions, key: cbtAnswerKeys })
        .from(cbtQuestions)
        .leftJoin(cbtAnswerKeys, eq(cbtAnswerKeys.questionId, cbtQuestions.id))
        .where(eq(cbtQuestions.testId, test.id))
        .orderBy(asc(cbtQuestions.position));
      const [attempts] = await db.select({ n: sql<number>`count(*)::int` }).from(cbtAttempts).where(eq(cbtAttempts.testId, test.id));
      return {
        test: toAdminTest(test, questions.length, attempts?.n ?? 0),
        questions: questions.map(({ q, key }) => ({
          id: q.id,
          position: q.position,
          subject: q.subject,
          type: q.type,
          prompt: q.prompt,
          options: q.options,
          acceptedAnswers: key?.acceptedAnswers ?? [],
          explanation: key?.explanation ?? "",
        })),
      };
    });

    // Add questions to the bank, after the ones already there.
    app.post("/api/admin/cbt/tests/:slug/questions", async (request, reply) => {
      const actor = request.auth!;
      const { slug } = parseInput(slugParam, request.params);
      const { questions } = parseInput(addQuestionsBody, request.body);
      const out = await db.transaction(async (tx) => {
        const test = await managedTest(tx, actor.roles, slug, true);
        const [last] = await tx.select({ max: sql<number>`coalesce(max(${cbtQuestions.position}), 0)::int` }).from(cbtQuestions).where(eq(cbtQuestions.testId, test.id));
        const stored = questions.map(toStoredQuestion);
        const rows = await tx
          .insert(cbtQuestions)
          .values(stored.map((s, i) => ({ ...s.question, testId: test.id, position: (last?.max ?? 0) + i + 1 })))
          .returning({ id: cbtQuestions.id });
        await tx.insert(cbtAnswerKeys).values(rows.map((r, i) => ({ questionId: r.id, ...stored[i]!.key })));
        await audit(tx, request.clientIp, actor.memberId, AuditAction.cbtQuestionsChanged, test, { added: rows.length });
        return { ids: rows.map((r) => r.id), bankSize: await bankSize(tx, test.id) };
      });
      return reply.status(201).send(out);
    });

    /** The question and its test, if the caller manages that kind. */
    async function managedQuestion(tx: Pick<Database, "select">, roles: string[], id: string) {
      const [row] = await tx
        .select({ q: cbtQuestions, test: cbtTests })
        .from(cbtQuestions)
        .innerJoin(cbtTests, eq(cbtTests.id, cbtQuestions.testId))
        .where(eq(cbtQuestions.id, id))
        .for("update", { of: cbtQuestions });
      if (!row || !canManage(roles, row.test.kind)) throw notFound();
      return row;
    }

    // Fix a question. Results already graded keep their marks; only later attempts see the change.
    app.put("/api/admin/cbt/questions/:id", async (request) => {
      const actor = request.auth!;
      const { id } = parseInput(questionParam, request.params);
      const input = parseInput(questionInputSchema, request.body);
      return db.transaction(async (tx) => {
        const { test } = await managedQuestion(tx, actor.roles, id);
        const stored = toStoredQuestion(input);
        await tx.update(cbtQuestions).set(stored.question).where(eq(cbtQuestions.id, id));
        await tx
          .insert(cbtAnswerKeys)
          .values({ questionId: id, ...stored.key })
          .onConflictDoUpdate({ target: cbtAnswerKeys.questionId, set: { ...stored.key, updatedAt: new Date() } });
        await audit(tx, request.clientIp, actor.memberId, AuditAction.cbtQuestionsChanged, test, { edited: 1 });
        return { status: "ok" };
      });
    });

    // Remove a question that nobody has been asked yet. A published test keeps enough for a draw.
    app.delete("/api/admin/cbt/questions/:id", async (request) => {
      const actor = request.auth!;
      const { id } = parseInput(questionParam, request.params);
      return db.transaction(async (tx) => {
        const { test } = await managedQuestion(tx, actor.roles, id);
        const [used] = await tx.select({ id: cbtAttemptAnswers.id }).from(cbtAttemptAnswers).where(eq(cbtAttemptAnswers.questionId, id)).limit(1);
        if (used) throw new AppError(409, "question_in_use", "Members have already answered this question, so it can't be deleted. Edit it instead.");
        if (test.isPublished && (await bankSize(tx, test.id)) - 1 < test.questionCount) {
          throw new AppError(409, "bank_too_small", "A published test needs enough questions for one attempt. Unpublish it first.");
        }
        await tx.delete(cbtQuestions).where(eq(cbtQuestions.id, id));
        await audit(tx, request.clientIp, actor.memberId, AuditAction.cbtQuestionsChanged, test, { deleted: 1 });
        return { status: "ok" };
      });
    });

    // Results: one row per attempt, best scores first, each with its score per subject.
    app.get("/api/admin/cbt/tests/:slug/attempts", async (request) => {
      const { slug } = parseInput(slugParam, request.params);
      const test = await managedTest(db, request.auth!.roles, slug);
      const rows = await db
        .select({
          id: cbtAttempts.id,
          status: cbtAttempts.status,
          startedAt: cbtAttempts.startedAt,
          submittedAt: cbtAttempts.submittedAt,
          submitReason: cbtAttempts.submitReason,
          correct: cbtAttempts.scoreCorrect,
          total: cbtAttempts.scoreTotal,
          tabSwitches: cbtAttempts.tabSwitches,
          fullName: members.fullName,
          matricNumber: members.matricNumber,
          level: members.level,
        })
        .from(cbtAttempts)
        .innerJoin(members, eq(members.id, cbtAttempts.memberId))
        .where(eq(cbtAttempts.testId, test.id))
        .orderBy(sql`${cbtAttempts.scoreCorrect} desc nulls last`, asc(cbtAttempts.submittedAt));
      const ids = rows.map((r) => r.id);
      const bySubject = ids.length
        ? await db
            .select({
              attemptId: cbtAttemptAnswers.attemptId,
              subject: cbtQuestions.subject,
              correct: sql<number>`count(*) filter (where ${cbtAttemptAnswers.isCorrect})::int`,
              total: sql<number>`count(*)::int`,
            })
            .from(cbtAttemptAnswers)
            .innerJoin(cbtQuestions, eq(cbtQuestions.id, cbtAttemptAnswers.questionId))
            .where(inArray(cbtAttemptAnswers.attemptId, ids))
            .groupBy(cbtAttemptAnswers.attemptId, cbtQuestions.subject)
            .orderBy(asc(cbtQuestions.subject))
        : [];
      return {
        attempts: rows.map((r) => ({
          ...r,
          startedAt: r.startedAt.toISOString(),
          submittedAt: r.submittedAt?.toISOString() ?? null,
          perSubject: bySubject.filter((b) => b.attemptId === r.id).map(({ subject, correct, total }) => ({ subject, correct, total })),
        })),
      };
    });
  };
}
