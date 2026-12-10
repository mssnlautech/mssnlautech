import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseCsv } from "../src/dawrah/csv";
import { examPassed, parseExamQuestionRows } from "../src/domain/dawrah-exam";
import { GOOD_CAPTCHA, call, createSignedInUser, giveRole, makeApp, nextId, type TestApp } from "./helpers";

let t: TestApp;
beforeAll(async () => {
  t = await makeApp();
});
afterAll(async () => {
  await t.close();
});

const json = <T = Record<string, unknown>>(res: { body: string }) => JSON.parse(res.body) as T;
const errCode = (res: { body: string }) => json<{ error: { code: string } }>(res).error.code;

type Question = { id: string; prompt: string; options: string[] };
type AdminQuestion = Question & { position: number; correctIndex: number };
type Started = { status: "in_progress"; attempt: { id: string; token: string; deadlineAt: string; startedAt: string; questions: Question[]; answers: Record<string, number> } };
type Result = {
  score: number;
  total: number;
  percent: number;
  passed: boolean;
  passPercent: number;
  answersReleased: boolean;
  review: null | Array<{ id: string; correctIndex: number; chosenIndex: number | null }>;
};

const QUESTIONS_CSV = [
  "Question,Option A,Option B,Option C,Option D,Answer",
  '"How many days is the Dawrah?",One,Two,Three,Four,C',
  '"ما هو أول أركان الإسلام؟",الشهادتان,الصلاة,الزكاة,الصوم,A',
  '"Which is a pillar of Islam?","Salah","Travel",,,"salah"',
  '"Best of speech is?","The Book of Allah","Poetry","News",,A',
  '"A question without an answer",Yes,No,,,',
].join("\n");

describe("dawrah exam CSV and scoring rules", () => {
  it("reads questions with letter or text answers, Arabic, and skips unusable rows", () => {
    const { questions, skipped } = parseExamQuestionRows(parseCsv(QUESTIONS_CSV));
    expect(questions).toHaveLength(4);
    expect(questions[0]).toEqual({ prompt: "How many days is the Dawrah?", options: ["One", "Two", "Three", "Four"], correctIndex: 2 });
    expect(questions[1]!.options[0]).toBe("الشهادتان");
    expect(questions[2]).toMatchObject({ options: ["Salah", "Travel"], correctIndex: 0 });
    expect(skipped).toEqual([{ rowNumber: 6, reason: "No answer given." }]);
    expect(() => parseExamQuestionRows(parseCsv("Name,Phone\nA,1"))).toThrow(/Question/);
  });

  it("passes at the pass mark exactly", () => {
    expect(examPassed(2, 4, 50)).toBe(true);
    expect(examPassed(1, 4, 50)).toBe(false);
    expect(examPassed(0, 0, 0)).toBe(false);
  });
});

describe("dawrah exam (CBT)", () => {
  async function organizer() {
    const admin = await createSignedInUser(t);
    await giveRole(t.db, admin.body.matricNumber as string, "dawrah_organizer");
    return admin.cookie;
  }
  async function attendee(cookie: string, days: number[]) {
    const email = `exam.taker${nextId()}@gmail.com`;
    for (const dayNumber of days) {
      const res = await call(
        t,
        "POST",
        "/api/admin/dawrah/attendance",
        { officialName: "Exam Taker", email, phoneNumber: "08012345678", dayNumber, present: true },
        { cookie },
      );
      expect(res.statusCode).toBe(200);
    }
    return email;
  }
  const start = (email: string, examCode = "EXAM-2026") => call(t, "POST", "/api/dawrah/exam/start", { email, examCode, turnstileToken: GOOD_CAPTCHA });
  const lookup = () =>
    json<{ progress: { eligible: boolean; attendanceEligible: boolean; certificate: unknown; exam: { status: string; passed: boolean | null } | null } }>;

  it("runs the whole exam: setup, attendees only, resume, score, answers later, and the certificate", async () => {
    const cookie = await organizer();
    expect(json<{ exam: null }>(await call(t, "GET", "/api/admin/dawrah/exam", undefined, { cookie })).exam).toBeNull();
    // Questions need an exam first.
    expect(errCode(await call(t, "PUT", "/api/admin/dawrah/exam/questions", { csvText: QUESTIONS_CSV }, { cookie }))).toBe("dawrah_exam_not_found");

    const created = await call(t, "PATCH", "/api/admin/dawrah/exam", { title: "Dawrah Exam 2026", durationMinutes: 20, examCode: "exam-2026" }, { cookie });
    expect(created.statusCode).toBe(200);
    expect(json(created)).toMatchObject({ exam: { title: "Dawrah Exam 2026", durationMinutes: 20, passPercent: 50, examCode: "EXAM-2026", isOpen: false, requiredForCertificate: true } });
    expect(errCode(await call(t, "PATCH", "/api/admin/dawrah/exam", { isOpen: true }, { cookie }))).toBe("dawrah_exam_no_questions");

    const uploaded = await call(t, "PUT", "/api/admin/dawrah/exam/questions", { csvText: QUESTIONS_CSV }, { cookie });
    expect(json(uploaded)).toMatchObject({ imported: 4, skipped: [{ rowNumber: 6 }] });
    // One typed in the dashboard, then removed again.
    const added = await call(t, "POST", "/api/admin/dawrah/exam/questions", { prompt: "Extra?", options: ["Yes", "No"], correctIndex: 1 }, { cookie });
    expect(json(added)).toMatchObject({ question: { position: 5, correctIndex: 1 } });
    const addedId = json<{ question: { id: string } }>(added).question.id;
    expect((await call(t, "DELETE", `/api/admin/dawrah/exam/questions/${addedId}`, undefined, { cookie })).statusCode).toBe(200);

    expect((await call(t, "PATCH", "/api/admin/dawrah/exam", { isOpen: true }, { cookie })).statusCode).toBe(200);
    const pub = json<{ exam: { questionCount: number; isOpen: boolean } }>(await call(t, "GET", "/api/dawrah/exam"));
    expect(pub.exam).toMatchObject({ questionCount: 4, isOpen: true });

    const key = new Map(
      json<{ questions: AdminQuestion[] }>(await call(t, "GET", "/api/admin/dawrah/exam", undefined, { cookie })).questions.map((q) => [q.id, q.correctIndex]),
    );

    // Only attendees, and only with the hall code.
    expect(errCode(await start(`not.here${nextId()}@gmail.com`))).toBe("dawrah_attendee_not_found");
    const passer = await attendee(cookie, [1, 2]);
    const skipper = await attendee(cookie, [1, 2]);
    expect(errCode(await start(passer, "WRONG-CODE"))).toBe("invalid_exam_code");

    const first = await start(passer);
    expect(first.statusCode).toBe(200);
    const s1 = json<Started>(first);
    expect(s1.status).toBe("in_progress");
    expect(s1.attempt.questions).toHaveLength(4);
    expect(JSON.stringify(s1.attempt.questions)).not.toContain("correctIndex");
    expect(new Date(s1.attempt.deadlineAt).getTime() - new Date(s1.attempt.startedAt).getTime()).toBe(20 * 60_000);

    // Three right, one wrong.
    const ids = s1.attempt.questions.map((q) => q.id);
    const answers: Record<string, number> = {};
    ids.forEach((id, i) => (answers[id] = i === 0 ? (key.get(id)! + 1) % 2 : key.get(id)!));
    const saved = await call(t, "POST", "/api/dawrah/exam/save", { attemptId: s1.attempt.id, token: s1.attempt.token, answers: { [ids[0]!]: answers[ids[0]!] } });
    expect(saved.statusCode).toBe(200);

    // Starting again resumes the same attempt with what was saved, and the old token stops working.
    const s2 = json<Started>(await start(passer));
    expect(s2.attempt.id).toBe(s1.attempt.id);
    expect(s2.attempt.questions.map((q) => q.id)).toEqual(ids);
    expect(s2.attempt.answers).toEqual({ [ids[0]!]: answers[ids[0]!] });
    expect(errCode(await call(t, "POST", "/api/dawrah/exam/save", { attemptId: s1.attempt.id, token: s1.attempt.token, answers: {} }))).toBe("invalid_exam_token");

    const submitted = await call(t, "POST", "/api/dawrah/exam/submit", { attemptId: s2.attempt.id, token: s2.attempt.token, answers });
    expect(submitted.statusCode).toBe(200);
    expect(json<{ result: Result }>(submitted).result).toMatchObject({ score: 3, total: 4, percent: 75, passed: true, passPercent: 50, review: null });

    // Done: starting again shows the result (even with no code needed), and the questions are locked.
    expect(json<{ status: string; result: Result }>(await start(passer, "ANY-CODE"))).toMatchObject({ status: "submitted", result: { score: 3 } });
    expect(errCode(await call(t, "PUT", "/api/admin/dawrah/exam/questions", { csvText: QUESTIONS_CSV }, { cookie }))).toBe("dawrah_exam_started");
    const result = await call(t, "POST", "/api/dawrah/exam/result", { email: passer, turnstileToken: GOOD_CAPTCHA });
    expect(json(result)).toMatchObject({ result: { score: 3, review: null }, inProgress: false });

    // Correct answers once organisers release them.
    await call(t, "PATCH", "/api/admin/dawrah/exam", { answersReleased: true }, { cookie });
    const review = json<{ result: Result }>(await call(t, "POST", "/api/dawrah/exam/result", { email: passer, turnstileToken: GOOD_CAPTCHA })).result.review!;
    expect(review).toHaveLength(4);
    expect(review[0]).toMatchObject({ id: ids[0], correctIndex: key.get(ids[0]!), chosenIndex: answers[ids[0]!] });

    // The certificate needs 2 days AND a pass.
    await call(t, "PUT", "/api/admin/dawrah/certificates/release", { released: true }, { cookie });
    const passed = lookup()(await call(t, "POST", "/api/dawrah/lookup", { email: passer, turnstileToken: GOOD_CAPTCHA }));
    expect(passed.progress).toMatchObject({ eligible: true, attendanceEligible: true, exam: { status: "submitted", passed: true } });
    expect(passed.progress.certificate).not.toBeNull();
    const skipped = lookup()(await call(t, "POST", "/api/dawrah/lookup", { email: skipper, turnstileToken: GOOD_CAPTCHA }));
    expect(skipped.progress).toMatchObject({ eligible: false, attendanceEligible: true, certificate: null, exam: { status: "not_taken", passed: null } });

    // A higher pass mark takes the certificate away; lowering it again brings it back with the same code.
    const code = (passed.progress.certificate as { verificationCode: string }).verificationCode;
    await call(t, "PATCH", "/api/admin/dawrah/exam", { passPercent: 80 }, { cookie });
    expect(lookup()(await call(t, "POST", "/api/dawrah/lookup", { email: passer, turnstileToken: GOOD_CAPTCHA })).progress.certificate).toBeNull();
    await call(t, "PATCH", "/api/admin/dawrah/exam", { passPercent: 50 }, { cookie });
    expect((await call(t, "GET", `/api/dawrah/certificates/${code}`)).statusCode).toBe(200);

    // Fixing the answer key rescored the attempt: the question they got wrong now counts.
    const fixed = await call(t, "PATCH", `/api/admin/dawrah/exam/questions/${ids[0]}`, { correctIndex: answers[ids[0]!] }, { cookie });
    expect(json(fixed)).toMatchObject({ rescored: 1 });
    expect(errCode(await call(t, "PATCH", `/api/admin/dawrah/exam/questions/${ids[0]}`, { options: ["One", "Two", "Three", "Four", "Five"] }, { cookie }))).toBe(
      "dawrah_exam_options_locked",
    );
    const overview = json<{ attempts: Array<{ email: string; score: number }>; stats: { started: number; submitted: number; passed: number } }>(
      await call(t, "GET", "/api/admin/dawrah/exam", undefined, { cookie }),
    );
    expect(overview.attempts.find((a) => a.email === passer)?.score).toBe(4);
    expect(overview.stats).toMatchObject({ started: 1, submitted: 1, passed: 1 });

    const csv = await call(t, "GET", "/api/admin/dawrah/exam/results.csv", undefined, { cookie });
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.body).toContain(passer);

    // Resetting lets them sit it again, and the certificate waits for the new attempt.
    const attendeeId = (
      json<{ attempts: Array<{ email: string; attendeeId: string }> }>(await call(t, "GET", "/api/admin/dawrah/exam", undefined, { cookie })).attempts.find(
        (a) => a.email === passer,
      )!
    ).attendeeId;
    expect((await call(t, "DELETE", `/api/admin/dawrah/exam/attempts/${attendeeId}`, undefined, { cookie })).statusCode).toBe(200);
    expect((await call(t, "GET", `/api/dawrah/certificates/${code}`)).statusCode).toBe(404);
    expect(json<Started>(await start(passer)).status).toBe("in_progress");

    // Only Dawrah staff manage the exam.
    const member = await createSignedInUser(t);
    expect((await call(t, "GET", "/api/admin/dawrah/exam", undefined, { cookie: member.cookie })).statusCode).toBe(403);
  });

  it("closes an attempt that ran out of time with what was saved in time", async () => {
    // The exam from the test above is still open, with answers released.
    const cookie = await organizer();
    const email = await attendee(cookie, [1]);
    const s = json<Started>(await start(email));
    const [q1] = s.attempt.questions;
    await call(t, "POST", "/api/dawrah/exam/save", { attemptId: s.attempt.id, token: s.attempt.token, answers: { [q1!.id]: 0 } });

    // Time ran out ten minutes ago.
    await t.db.execute(
      sql`update dawrah_exam_attempts set started_at = now() - interval '40 minutes', deadline_at = now() - interval '10 minutes' where id = ${s.attempt.id}`,
    );
    expect(errCode(await call(t, "POST", "/api/dawrah/exam/save", { attemptId: s.attempt.id, token: s.attempt.token, answers: { [q1!.id]: 1 } }))).toBe(
      "dawrah_exam_time_up",
    );
    const late = await call(t, "POST", "/api/dawrah/exam/submit", {
      attemptId: s.attempt.id,
      token: s.attempt.token,
      answers: Object.fromEntries(s.attempt.questions.map((q) => [q.id, 0])),
    });
    expect(late.statusCode).toBe(200);
    // Only the saved answer to the first question counted.
    const answered = json<{ result: Result }>(late).result.review!.filter((r) => r.chosenIndex !== null);
    expect(answered).toEqual([expect.objectContaining({ id: q1!.id, chosenIndex: 0 })]);
  });
});
