import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseCsv } from "../src/dawrah/csv";
import {
  addMissingExamAttempts,
  applyExamImport,
  ExamImportError,
  parseFormsTimestamp,
  parseGoogleFormsResponses,
  planExamImport,
} from "../src/dawrah/exam-import";
import { dawrahAttendees } from "../src/db/schema";
import { parseExamQuestionRows } from "../src/domain/dawrah-exam";
import { GOOD_CAPTCHA, call, createSignedInUser, giveRole, makeApp, nextId, type TestApp } from "./helpers";

const QUESTIONS_CSV = [
  "Question,Option A,Option B,Option C,Option D,Answer",
  '"Pick the odd one out.",Surah Al-Qamar,Surah Ya-Sin,Surah Faatir,Surah Az-Zumar,B',
  '"The Qur’an is to be recited with ________.",Tajweed,Tarteel,Haste,Song,B',
  '"ما معنى ""الذكر""؟",القرآن,الشعر,,,A',
].join("\n");

// As Google Sheets exports a Forms quiz: Timestamp, Email Address, Score, the name question, then
// the questions (here numbered by the organiser).
const header = '"Timestamp","Email Address","Score","Name","1. Pick the odd one out.","2. The Qur’an is to be recited with ________.","3. ما معنى ""الذكر""؟"';
const row = (time: string, email: string, score: string, name: string, a: string[]) =>
  [time, email, score, name, ...a].map((c) => `"${c.replace(/"/g, '""')}"`).join(",");

const questions = () => parseExamQuestionRows(parseCsv(QUESTIONS_CSV)).questions;

describe("Google Forms exam import: reading the files", () => {
  it("reads Google Sheets timestamps at the Lagos offset, month first unless told otherwise", () => {
    expect(parseFormsTimestamp("12/11/2026 9:02:46", "+01:00")?.toISOString()).toBe("2026-12-11T08:02:46.000Z");
    expect(parseFormsTimestamp("11/12/2026 21:29:59", "+01:00", "dmy")?.toISOString()).toBe("2026-12-11T20:29:59.000Z");
    expect(parseFormsTimestamp("2026-12-11 09:02:46", "+01:00")?.toISOString()).toBe("2026-12-11T08:02:46.000Z");
    expect(parseFormsTimestamp("2/31/2026 9:00:00", "+01:00")).toBeNull();
    expect(parseFormsTimestamp("yesterday", "+01:00")).toBeNull();
  });

  it("maps every answer to its option, strips question numbers, and keeps blanks as unanswered", () => {
    const csv = [header, row("12/11/2026 9:02:46", " Ada@Gmail.com ", "2 / 3", "Ada", ["Surah Ya-Sin", "tajweed", "القرآن"]), row("12/11/2026 9:05:00", "b@gmail.com", "0 / 3", "B", ["", "Tajweed", ""])].join("\n");
    const responses = parseGoogleFormsResponses(parseCsv(csv), questions());
    expect(responses).toHaveLength(2);
    expect(responses[0]).toMatchObject({ rowNumber: 2, email: "ada@gmail.com", name: "Ada", formsScore: 2, answers: [1, 0, 0] });
    expect(responses[1]!.answers).toEqual([null, 0, null]);
  });

  it("stops on a different question, an unknown answer or a missing column", () => {
    const wrongQuestion = header.replace("Pick the odd one out.", "Pick the even one out.");
    expect(() => parseGoogleFormsResponses(parseCsv(`${wrongQuestion}\n${row("12/11/2026 9:00:00", "a@gmail.com", "", "A", ["", "", ""])}`), questions())).toThrow(
      /Question 1 differs/,
    );
    const unknown = `${header}\n${row("12/11/2026 9:00:00", "a@gmail.com", "", "A", ["Surah Yusuf", "", ""])}`;
    expect(() => parseGoogleFormsResponses(parseCsv(unknown), questions())).toThrow(ExamImportError);
    expect(() => parseGoogleFormsResponses(parseCsv("Timestamp,Name\n1,2"), questions())).toThrow(/Email Address/);
    const fewer = parseExamQuestionRows(parseCsv(QUESTIONS_CSV.split("\n").slice(0, 3).join("\n"))).questions;
    expect(() => parseGoogleFormsResponses(parseCsv(`${header}\n${row("12/11/2026 9:00:00", "a@gmail.com", "", "A", ["", "", ""])}`), fewer)).toThrow(
      /3 question column\(s\), the questions file 2/,
    );
  });

  it("plans one attempt per attendee: first try counts, aliases link other emails, Google's scores are checked", () => {
    const qs = questions();
    const csv = [
      header,
      row("12/11/2026 10:00:00", "ada@gmail.com", "3 / 3", "Ada (second try)", ["Surah Ya-Sin", "Tarteel", "القرآن"]),
      row("12/11/2026 9:00:00", "ada@gmail.com", "1 / 3", "Ada", ["Surah Ya-Sin", "Tajweed", "الشعر"]),
      row("12/11/2026 9:10:00", "bola.other@gmail.comm", "2 / 3", "Bola", ["Surah Ya-Sin", "Tarteel", "الشعر"]),
      row("12/11/2026 9:20:00", "stranger@gmail.com", "0 / 3", "Stranger", ["Surah Faatir", "Tajweed", "الشعر"]),
      row("12/11/2026 9:30:00", "chi@gmail.com", "3 / 3", "Chi", ["Surah Faatir", "Tajweed", "الشعر"]),
    ].join("\n");
    const responses = parseGoogleFormsResponses(parseCsv(csv), qs);
    const attendees = [
      { id: "ada", email: "ada@gmail.com" },
      { id: "bola", email: "bola@gmail.com" },
      { id: "chi", email: "chi@gmail.com" },
    ];
    const plan = planExamImport(responses, qs, attendees, new Map([["bola.other@gmail.comm", "bola@gmail.com"]]));
    expect(plan.attempts.map((a) => [a.attendeeId, a.score, a.viaAlias])).toEqual([
      ["ada", 1, false],
      ["bola", 2, true],
      ["chi", 0, false],
    ]);
    expect(plan.repeats.map((r) => r.name)).toEqual(["Ada (second try)"]);
    expect(plan.unmatched.map((r) => r.name)).toEqual(["Stranger"]);
    // Chi's row claims 3/3 for answers that score 0: the key or the options are wrong.
    expect(plan.scoreMismatches).toEqual([{ rowNumber: 6, formsScore: 3, score: 0 }]);
    expect(() => planExamImport(responses, qs, attendees, new Map([["x@gmail.com", "nobody@gmail.com"]]))).toThrow(/no attendee/);
  });
});

describe("Google Forms exam import: into the site", () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await makeApp();
  });
  afterAll(async () => {
    await t.close();
  });

  const json = <T = Record<string, unknown>>(res: { body: string }) => JSON.parse(res.body) as T;

  it("imports as if taken on the site: results, correct answers, certificates with the score", async () => {
    const admin = await createSignedInUser(t);
    await giveRole(t.db, admin.body.matricNumber as string, "dawrah_organizer");
    const cookie = admin.cookie;
    const attendee = async (days: number[]) => {
      const email = `forms.taker${nextId()}@gmail.com`;
      for (const dayNumber of days) {
        await call(t, "POST", "/api/admin/dawrah/attendance", { officialName: "Forms Taker", email, phoneNumber: "08012345678", dayNumber, present: true }, { cookie });
      }
      return email;
    };
    const full = await attendee([1, 2, 3]);
    const low = await attendee([1, 2]);
    const oneDay = await attendee([1]);
    const absentFromExam = await attendee([1, 2, 3]);

    // An organiser saved the exam settings once (as happened in production): required, no questions.
    expect((await call(t, "PATCH", "/api/admin/dawrah/exam", { title: "Dawrah Exam" }, { cookie })).statusCode).toBe(200);

    const qs = questions();
    const csv = [
      header,
      row("12/11/2026 9:00:00", full, "3 / 3", "Full", ["Surah Ya-Sin", "Tarteel", "القرآن"]),
      row("12/11/2026 9:01:00", low, "0 / 3", "Low", ["Surah Faatir", "Tajweed", ""]),
      row("12/11/2026 9:02:00", oneDay, "3 / 3", "One day", ["Surah Ya-Sin", "Tarteel", "القرآن"]),
      row("12/11/2026 9:03:00", "not.listed@gmail.com", "3 / 3", "Not listed", ["Surah Ya-Sin", "Tarteel", "القرآن"]),
    ].join("\n");
    const responses = parseGoogleFormsResponses(parseCsv(csv), qs);
    const attendees = await t.db.select({ id: dawrahAttendees.id, email: dawrahAttendees.email }).from(dawrahAttendees);
    const plan = planExamImport(responses, qs, attendees);
    expect(plan).toMatchObject({ unmatched: [{ name: "Not listed" }], scoreMismatches: [] });

    const now = new Date("2026-12-22T18:00:00Z");
    const result = await t.db.transaction((tx) => applyExamImport(tx, { questions: qs, plan, settings: { passPercent: 0, answersReleased: true, requiredForCertificate: true }, now }));
    expect(result).toEqual({ questions: 3, attempts: 3 });

    // Public exam info: closed, no pass mark, answers out.
    expect(json(await call(t, "GET", "/api/dawrah/exam"))).toMatchObject({ exam: { questionCount: 3, isOpen: false, passPercent: 0, answersReleased: true, requiredForCertificate: true } });

    // "Check my result" works with just the Gmail, with the review in the form's order.
    const res = json<{ result: { score: number; total: number; passed: boolean; submittedAt: string; review: Array<{ prompt: string; chosenIndex: number | null; correctIndex: number }> } }>(
      await call(t, "POST", "/api/dawrah/exam/result", { email: low, turnstileToken: GOOD_CAPTCHA }),
    );
    expect(res.result).toMatchObject({ score: 0, total: 3, passed: true, submittedAt: "2026-12-11T08:01:00.000Z" });
    expect(res.result.review.map((q) => [q.prompt, q.chosenIndex, q.correctIndex])).toEqual([
      ["Pick the odd one out.", 2, 1],
      ["The Qur’an is to be recited with ________.", 0, 1],
      ['ما معنى "الذكر"؟', null, 0],
    ]);

    // Organiser view lists the three attempts.
    const admin2 = json<{ stats: { submitted: number; passed: number } }>(await call(t, "GET", "/api/admin/dawrah/exam", undefined, { cookie }));
    expect(admin2.stats).toEqual({ started: 3, submitted: 3, passed: 3 });

    // Certificates: any attendance AND, while the exam is required, the exam. One day is enough;
    // not sitting the required exam gets none.
    await call(t, "PUT", "/api/admin/dawrah/certificates/release", { released: true }, { cookie });
    const progress = async (email: string) =>
      json<{ progress: { eligible: boolean; certificate: null | { verificationCode: string; examScore: number | null; examTotal: number | null } } }>(
        await call(t, "POST", "/api/dawrah/lookup", { email, turnstileToken: GOOD_CAPTCHA }),
      ).progress;
    const fullCert = (await progress(full)).certificate!;
    expect(fullCert).toMatchObject({ examScore: 3, examTotal: 3 });
    expect((await progress(low)).certificate).toMatchObject({ examScore: 0, examTotal: 3 });
    expect(await progress(oneDay)).toMatchObject({ eligible: true, certificate: { examScore: 3, examTotal: 3 } });
    expect(await progress(absentFromExam)).toMatchObject({ eligible: false, certificate: null });

    // The verify page shows the same score.
    const verified = json<{ certificate: Record<string, unknown> }>(await call(t, "GET", `/api/dawrah/certificates/${fullCert.verificationCode}`));
    expect(verified.certificate).toMatchObject({ verificationCode: fullCert.verificationCode, examScore: 3, examTotal: 3 });
    expect(verified.certificate).not.toHaveProperty("attendeeId");

    // Never twice: once attempts exist the import refuses, and nothing changes.
    await expect(t.db.transaction((tx) => applyExamImport(tx, { questions: qs, plan, settings: { passPercent: 0, answersReleased: true, requiredForCertificate: true }, now }))).rejects.toThrow(
      /already exist/,
    );

    // Later the office confirms the unlisted taker attended: add their attendance, then only their attempt.
    for (const dayNumber of [1, 2]) {
      await call(t, "POST", "/api/admin/dawrah/attendance", { officialName: "Not listed", email: "not.listed@gmail.com", phoneNumber: "08012345678", dayNumber, present: true }, { cookie });
    }
    const again = planExamImport(responses, qs, await t.db.select({ id: dawrahAttendees.id, email: dawrahAttendees.email }).from(dawrahAttendees));
    expect(await t.db.transaction((tx) => addMissingExamAttempts(tx, { questions: qs, plan: again, now }))).toEqual({ added: 1, alreadyHad: 3 });
    expect((await progress("not.listed@gmail.com")).certificate).toMatchObject({ examScore: 3, examTotal: 3 });
    expect((await progress(low)).certificate).toMatchObject({ examScore: 0 });
    // Nothing left to add, and a different questions file is refused.
    expect(await t.db.transaction((tx) => addMissingExamAttempts(tx, { questions: qs, plan: again, now }))).toEqual({ added: 0, alreadyHad: 4 });
    const changed = qs.map((q, i) => (i === 0 ? { ...q, correctIndex: 0 } : q));
    await expect(t.db.transaction((tx) => addMissingExamAttempts(tx, { questions: changed, plan: again, now }))).rejects.toThrow(/differs/);
  });
});

describe("Google Forms exam import: not required for the certificate", () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await makeApp();
  });
  afterAll(async () => {
    await t.close();
  });

  const json = <T = Record<string, unknown>>(res: { body: string }) => JSON.parse(res.body) as T;

  it("gives every attendee a certificate; the score shows only for those who sat it", async () => {
    const admin = await createSignedInUser(t);
    await giveRole(t.db, admin.body.matricNumber as string, "dawrah_organizer");
    const cookie = admin.cookie;
    const attendee = async (days: number[]) => {
      const email = `optional.taker${nextId()}@gmail.com`;
      for (const dayNumber of days) {
        await call(t, "POST", "/api/admin/dawrah/attendance", { officialName: "Optional Taker", email, phoneNumber: "08012345678", dayNumber, present: true }, { cookie });
      }
      return email;
    };
    const sat = await attendee([1, 2, 3]);
    const skipped = await attendee([2, 3]);
    const oneDay = await attendee([3]);

    const qs = questions();
    const csv = [header, row("12/11/2026 9:00:00", sat, "2 / 3", "Sat", ["Surah Ya-Sin", "Tarteel", "الشعر"]), row("12/11/2026 9:01:00", oneDay, "3 / 3", "One day", ["Surah Ya-Sin", "Tarteel", "القرآن"])].join("\n");
    const plan = planExamImport(
      parseGoogleFormsResponses(parseCsv(csv), qs),
      qs,
      await t.db.select({ id: dawrahAttendees.id, email: dawrahAttendees.email }).from(dawrahAttendees),
    );
    const now = new Date("2026-12-24T10:00:00Z");
    await t.db.transaction((tx) =>
      applyExamImport(tx, { questions: qs, plan, settings: { passPercent: 0, answersReleased: true, requiredForCertificate: false, durationMinutes: 10 }, now }),
    );
    expect(json(await call(t, "GET", "/api/dawrah/exam"))).toMatchObject({ exam: { durationMinutes: 10, requiredForCertificate: false } });

    await call(t, "PUT", "/api/admin/dawrah/certificates/release", { released: true }, { cookie });
    const cert = async (email: string) =>
      json<{ progress: { certificate: null | { examScore: number | null; examTotal: number | null } } }>(
        await call(t, "POST", "/api/dawrah/lookup", { email, turnstileToken: GOOD_CAPTCHA }),
      ).progress.certificate;
    expect(await cert(sat)).toMatchObject({ examScore: 2, examTotal: 3 });
    expect(await cert(skipped)).toMatchObject({ examScore: null, examTotal: null });
    expect(await cert(oneDay)).toMatchObject({ examScore: 3, examTotal: 3 });
  });
});
