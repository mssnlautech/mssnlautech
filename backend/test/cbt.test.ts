import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CBT_MANAGERS, CBT_STAFF_ROLES, isCorrect, seededShuffle } from "../src/domain/cbt";
import { call, createSignedInUser, createVerifiedMember, giveRole, makeApp, nextId, schema, type TestApp } from "./helpers";

let t: TestApp;
let director: Awaited<ReturnType<typeof createSignedInUser>>;
let coordinator: Awaited<ReturnType<typeof createSignedInUser>>;
beforeAll(async () => {
  t = await makeApp();
  director = await createSignedInUser(t);
  await giveRole(t.db, director.body.matricNumber as string, "director_of_studies");
  coordinator = await createSignedInUser(t);
  await giveRole(t.db, coordinator.body.matricNumber as string, "madrasah_coordinator");
});
afterAll(async () => {
  await t.close();
});

const questions = [
  { type: "mcq", subject: "Algebra", prompt: "If 3x + 7 = 22, what is x?", options: ["3", "5", "7"], correct: 1, explanation: "3x = 15." },
  { type: "mcq", subject: "Sets", prompt: "Subsets of a 4-element set?", options: ["4", "8", "16"], correct: 2, explanation: "2^4 = 16." },
  { type: "short", subject: "Indices", prompt: "Evaluate 2^3 x 2^2.", accepted: ["32", "thirty two"], explanation: "2^5 = 32." },
];

/** A published tutorial test with the three questions above, all drawn each time. */
async function publishedTest(extra: Record<string, unknown> = {}) {
  const slug = `mth-${nextId()}`;
  const created = await call(t, "POST", "/api/admin/cbt/tests", { slug, kind: "tutorial", title: "Practice", courseCode: "mth101", description: "Practice set.", durationMinutes: 15, questionCount: 3, ...extra }, { cookie: director.cookie });
  if (created.statusCode !== 201) throw new Error(`create failed: ${created.body}`);
  await call(t, "POST", `/api/admin/cbt/tests/${slug}/questions`, { questions }, { cookie: director.cookie });
  const pub = await call(t, "PATCH", `/api/admin/cbt/tests/${slug}`, { isPublished: true }, { cookie: director.cookie });
  if (pub.statusCode !== 200) throw new Error(`publish failed: ${pub.body}`);
  return slug;
}

type ClientQuestion = { id: string; type: string; prompt: string; options?: { id: string; text: string }[] };

/** Right answers by looking at the prompt (the test knows the bank). */
function rightAnswers(qs: ClientQuestion[]) {
  return Object.fromEntries(
    qs.map((q) => {
      if (q.type === "short") return [q.id, " Thirty  Two "];
      const want = q.prompt.startsWith("If 3x") ? "5" : "16";
      return [q.id, q.options!.find((o) => o.text === want)!.id];
    }),
  );
}

describe("grading rules", () => {
  it("matches MCQ ids exactly and short answers loosely", () => {
    expect(isCorrect("mcq", "b", ["b"])).toBe(true);
    expect(isCorrect("mcq", "B", ["b"])).toBe(false);
    expect(isCorrect("short", " Thirty Two", ["thirty two"])).toBe(true);
    expect(isCorrect("short", "", ["32"])).toBe(false);
    expect(isCorrect("short", null, ["32"])).toBe(false);
  });

  it("shuffles options the same way for the same seed", () => {
    const items = ["a", "b", "c", "d", "e"];
    expect(seededShuffle(items, "seed-1")).toEqual(seededShuffle(items, "seed-1"));
    expect([...seededShuffle(items, "seed-1")].sort()).toEqual(items);
  });
});

describe("staff: building tests", () => {
  it("keeps each coordinator to their own kind of test", async () => {
    const slug = `taharah-${nextId()}`;
    const body = { slug, kind: "madrasah", title: "Taharah", description: "Quiz.", durationMinutes: 10, questionCount: 1 };
    expect((await call(t, "POST", "/api/admin/cbt/tests", body, { cookie: director.cookie })).statusCode).toBe(403);
    expect((await call(t, "POST", "/api/admin/cbt/tests", body, { cookie: coordinator.cookie })).statusCode).toBe(201);
    // The director can't see or edit it either.
    expect((await call(t, "GET", `/api/admin/cbt/tests/${slug}`, undefined, { cookie: director.cookie })).statusCode).toBe(404);
    const list = (await call(t, "GET", "/api/admin/cbt/tests", undefined, { cookie: director.cookie })).json().tests;
    expect(list.some((x: { id: string }) => x.id === slug)).toBe(false);

    const member = await createVerifiedMember(t);
    expect((await call(t, "GET", "/api/admin/cbt/tests", undefined, { cookie: member.cookie })).statusCode).toBe(403);
  });

  it("lets a CBT editor build tutorial tests only", async () => {
    const editor = await createSignedInUser(t);
    await giveRole(t.db, editor.body.matricNumber as string, "cbt_editor");
    const slug = `editor-${nextId()}`;
    const created = await call(t, "POST", "/api/admin/cbt/tests", { slug, kind: "tutorial", title: "Mock", description: "x", durationMinutes: 5, questionCount: 1 }, { cookie: editor.cookie });
    expect(created.statusCode).toBe(201);
    expect((await call(t, "POST", `/api/admin/cbt/tests/${slug}/questions`, { questions: [questions[0]] }, { cookie: editor.cookie })).statusCode).toBe(201);
    expect((await call(t, "PATCH", `/api/admin/cbt/tests/${slug}`, { isPublished: true }, { cookie: editor.cookie })).statusCode).toBe(200);
    expect((await call(t, "GET", `/api/admin/cbt/tests/${slug}/attempts`, undefined, { cookie: editor.cookie })).statusCode).toBe(200);

    const madrasah = `fiqh-${nextId()}`;
    const body = { slug: madrasah, kind: "madrasah", title: "Fiqh", description: "Quiz.", durationMinutes: 10, questionCount: 1 };
    expect((await call(t, "POST", "/api/admin/cbt/tests", body, { cookie: editor.cookie })).statusCode).toBe(403);
    expect((await call(t, "POST", "/api/admin/cbt/tests", body, { cookie: coordinator.cookie })).statusCode).toBe(201);
    expect((await call(t, "GET", `/api/admin/cbt/tests/${madrasah}`, undefined, { cookie: editor.cookie })).statusCode).toBe(404);
  });

  it("lets every staff role manage some kind of test, and only staff roles", () => {
    const managers = new Set(Object.values(CBT_MANAGERS).flat());
    expect([...managers].sort()).toEqual([...CBT_STAFF_ROLES].sort());
    expect(CBT_STAFF_ROLES).toContain("cbt_editor");
  });

  it("won't publish a test without enough questions, and validates questions", async () => {
    const slug = `empty-${nextId()}`;
    await call(t, "POST", "/api/admin/cbt/tests", { slug, kind: "tutorial", title: "Empty", description: "x", durationMinutes: 5, questionCount: 2 }, { cookie: director.cookie });
    const res = await call(t, "PATCH", `/api/admin/cbt/tests/${slug}`, { isPublished: true }, { cookie: director.cookie });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("bank_too_small");

    const bad = { type: "mcq", subject: "S", prompt: "P", options: ["a", "b"], correct: 2, explanation: "E" };
    expect((await call(t, "POST", `/api/admin/cbt/tests/${slug}/questions`, { questions: [bad] }, { cookie: director.cookie })).statusCode).toBe(400);
    expect((await call(t, "POST", "/api/admin/cbt/tests", { slug, kind: "tutorial", title: "Dup", description: "x", durationMinutes: 5, questionCount: 1 }, { cookie: director.cookie })).statusCode).toBe(409);
  });

  it("stores answer keys apart from questions and shows them to staff only", async () => {
    const slug = await publishedTest();
    const detail = (await call(t, "GET", `/api/admin/cbt/tests/${slug}`, undefined, { cookie: director.cookie })).json();
    expect(detail.test).toMatchObject({ courseCode: "MTH101", bankSize: 3, isPublished: true });
    expect(detail.questions.find((q: { type: string }) => q.type === "short").acceptedAnswers).toEqual(["32", "thirty two"]);
    const rows = await t.db.select().from(schema.cbtQuestions);
    expect(JSON.stringify(rows)).not.toContain("thirty two");
  });
});

describe("members: taking a test", () => {
  it("is for verified members, and lists only published tests", async () => {
    const slug = await publishedTest();
    const unverified = await createSignedInUser(t);
    expect((await call(t, "GET", "/api/cbt/tests", undefined, { cookie: unverified.cookie })).statusCode).toBe(403);

    const m = await createVerifiedMember(t);
    const tests = (await call(t, "GET", "/api/cbt/tests", undefined, { cookie: m.cookie })).json().tests;
    const mine = tests.find((x: { id: string }) => x.id === slug);
    expect(mine).toMatchObject({ kind: "tutorial", questionCount: 3, subjects: ["Algebra", "Indices", "Sets"] });
    expect(tests.some((x: { id: string }) => x.id.startsWith("empty-"))).toBe(false);
  });

  it("draws questions without answers, resumes the same attempt, and grades on the server", async () => {
    const slug = await publishedTest();
    const m = await createVerifiedMember(t);

    const start = await call(t, "POST", `/api/cbt/tests/${slug}/attempts`, undefined, { cookie: m.cookie });
    expect(start.statusCode).toBe(201);
    const { attempt, questions: drawn } = start.json();
    expect(drawn).toHaveLength(3);
    expect(start.body).not.toContain("explanation");
    expect(start.body).not.toContain("thirty two");

    // Starting again resumes, with options in the same order.
    const resume = await call(t, "POST", `/api/cbt/tests/${slug}/attempts`, undefined, { cookie: m.cookie });
    expect(resume.statusCode).toBe(200);
    expect(resume.json().attempt.id).toBe(attempt.id);
    expect(resume.json().questions).toEqual(drawn);

    // Progress is saved; answers to questions not in the attempt are ignored.
    const answers = rightAnswers(drawn);
    const shortId = drawn.find((q: ClientQuestion) => q.type === "short").id;
    await call(t, "PUT", `/api/cbt/attempts/${attempt.id}/answers`, { answers: { [shortId]: "32", "00000000-0000-4000-8000-000000000999": "x" }, tabSwitches: 1 }, { cookie: m.cookie });
    const view = (await call(t, "GET", `/api/cbt/attempts/${attempt.id}`, undefined, { cookie: m.cookie })).json();
    expect(view.answers).toEqual({ [shortId]: "32" });
    expect(view.attempt.tabSwitches).toBe(1);

    const submit = await call(t, "POST", `/api/cbt/attempts/${attempt.id}/submit`, { answers, tabSwitches: 1, reason: "manual" }, { cookie: m.cookie });
    expect(submit.statusCode).toBe(200);
    const { result } = submit.json();
    expect(result).toMatchObject({ correct: 3, total: 3, percent: 100, reason: "manual", tabSwitches: 1 });
    expect(result.review[0].explanation).not.toBe("");

    // A repeated submit returns the same result and changes nothing.
    const again = (await call(t, "POST", `/api/cbt/attempts/${attempt.id}/submit`, { answers: {}, reason: "manual" }, { cookie: m.cookie })).json();
    expect(again.result.correct).toBe(3);

    // Someone else's attempt is invisible.
    const other = await createVerifiedMember(t);
    expect((await call(t, "GET", `/api/cbt/attempts/${attempt.id}`, undefined, { cookie: other.cookie })).statusCode).toBe(404);

    const history = (await call(t, "GET", "/api/cbt/attempts", undefined, { cookie: m.cookie })).json().attempts;
    expect(history[0]).toMatchObject({ id: attempt.id, status: "submitted", correct: 3, total: 3 });
  });

  it("ignores answers sent after the deadline and closes overdue attempts with what was saved", async () => {
    const slug = await publishedTest();
    const m = await createVerifiedMember(t);
    const { attempt, questions: drawn } = (await call(t, "POST", `/api/cbt/tests/${slug}/attempts`, undefined, { cookie: m.cookie })).json();
    const shortId = drawn.find((q: ClientQuestion) => q.type === "short").id;
    await call(t, "PUT", `/api/cbt/attempts/${attempt.id}/answers`, { answers: { [shortId]: "32" } }, { cookie: m.cookie });

    // Pretend time ran out an hour ago.
    const past = new Date(Date.now() - 3_600_000);
    await t.db.update(schema.cbtAttempts).set({ startedAt: new Date(past.getTime() - 60_000), expiresAt: past }).where(eq(schema.cbtAttempts.id, attempt.id));

    const late = await call(t, "PUT", `/api/cbt/attempts/${attempt.id}/answers`, { answers: rightAnswers(drawn) }, { cookie: m.cookie });
    expect(late.statusCode).toBe(409);
    const { result } = (await call(t, "POST", `/api/cbt/attempts/${attempt.id}/submit`, { answers: rightAnswers(drawn), reason: "manual" }, { cookie: m.cookie })).json();
    expect(result).toMatchObject({ correct: 1, total: 3, reason: "time" });
  });

  it("enforces opening times and single attempts, and hides answers until a single-attempt test closes", async () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    const notOpen = await publishedTest({ opensAt: future });
    const m = await createVerifiedMember(t);
    const res = await call(t, "POST", `/api/cbt/tests/${notOpen}/attempts`, undefined, { cookie: m.cookie });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("test_not_open");

    const exam = await publishedTest({ singleAttempt: true, closesAt: future });
    const { attempt, questions: drawn } = (await call(t, "POST", `/api/cbt/tests/${exam}/attempts`, undefined, { cookie: m.cookie })).json();
    const { result } = (await call(t, "POST", `/api/cbt/attempts/${attempt.id}/submit`, { answers: rightAnswers(drawn) }, { cookie: m.cookie })).json();
    expect(result.correct).toBe(3);
    expect(result.review).toEqual([]);
    expect(result.reviewAvailableAt).toBe(new Date(future).toISOString());

    const second = await call(t, "POST", `/api/cbt/tests/${exam}/attempts`, undefined, { cookie: m.cookie });
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe("attempt_used");

    // Staff see the result; a question someone answered can't be deleted.
    const results = (await call(t, "GET", `/api/admin/cbt/tests/${exam}/attempts`, undefined, { cookie: director.cookie })).json().attempts;
    expect(results[0]).toMatchObject({ correct: 3, total: 3, matricNumber: m.body.matricNumber });
    // Per subject, adding up to the whole score.
    const perSubject: { correct: number; total: number }[] = results[0].perSubject;
    expect(perSubject.length).toBeGreaterThan(0);
    expect(perSubject.reduce((n, x) => n + x.total, 0)).toBe(3);
    expect(perSubject.reduce((n, x) => n + x.correct, 0)).toBe(3);
    const del = await call(t, "DELETE", `/api/admin/cbt/questions/${drawn[0].id}`, undefined, { cookie: director.cookie });
    expect(del.statusCode).toBe(409);
    expect(del.json().error.code).toBe("question_in_use");
  });
});
