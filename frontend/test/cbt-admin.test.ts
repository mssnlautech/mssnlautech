import { describe, expect, it } from "vitest";
import {
  changedSettings,
  fromLagosInput,
  manageableKinds,
  parsePastedQuestions,
  scoreText,
  suggestSlug,
  testStatus,
  toLagosInput,
  toQuestionInput,
  type AdminQuestion,
  type TestSettings,
} from "@/lib/cbt/admin";

describe("CBT staff helpers", () => {
  it("offers each role the kinds of test the backend lets it manage", () => {
    expect(manageableKinds(["super_admin"])).toEqual(["tutorial", "madrasah"]);
    expect(manageableKinds(["director_of_studies"])).toEqual(["tutorial"]);
    expect(manageableKinds(["cbt_editor"])).toEqual(["tutorial"]);
    expect(manageableKinds(["madrasah_coordinator"])).toEqual(["madrasah"]);
    expect(manageableKinds(["library_reviewer", "pro"])).toEqual([]);
  });

  it("says where a test stands for members", () => {
    const now = new Date("2026-12-27T12:00:00Z");
    const t = (isPublished: boolean, opensAt: string | null, closesAt: string | null) => testStatus({ isPublished, opensAt, closesAt }, now);
    expect(t(false, null, null)).toBe("draft");
    expect(t(false, "2026-01-01T00:00:00Z", null)).toBe("draft");
    expect(t(true, null, null)).toBe("open");
    expect(t(true, "2026-12-28T09:00:00Z", null)).toBe("scheduled");
    expect(t(true, "2026-12-26T09:00:00Z", "2026-12-27T12:00:00Z")).toBe("closed");
    expect(t(true, null, "2026-12-27T12:00:01Z")).toBe("open");
  });

  it("suggests a web address from the course code and title", () => {
    expect(suggestSlug("MTH101", "Mock CBT")).toBe("mth101-mock-cbt");
    expect(suggestSlug("", "  Fiqh: Taharah & Salah! ")).toBe("fiqh-taharah-salah");
    expect(suggestSlug("", "")).toBe("");
    expect(suggestSlug("", "a ".repeat(60)).length).toBeLessThanOrEqual(80);
    expect(suggestSlug("", "a ".repeat(60))).not.toMatch(/-$/);
  });

  it("reads and writes times in Lagos time, whatever the device timezone", () => {
    expect(toLagosInput("2026-12-28T08:00:00.000Z")).toBe("2026-12-28T09:00");
    expect(toLagosInput("2026-12-31T23:30:00.000Z")).toBe("2027-01-01T00:30");
    expect(toLagosInput(null)).toBe("");
    expect(fromLagosInput("2026-12-28T09:00")).toBe("2026-12-28T08:00:00.000Z");
    expect(fromLagosInput("")).toBeNull();
    expect(fromLagosInput(toLagosInput("2027-03-01T15:45:00.000Z"))).toBe("2027-03-01T15:45:00.000Z");
  });

  it("sends only the settings that changed", () => {
    const saved: TestSettings = {
      title: "Mock CBT",
      courseCode: "MTH101",
      description: "Timed mock.",
      opensAt: "2026-12-28T08:00:00.000Z",
      closesAt: null,
      durationMinutes: 15,
      questionCount: 6,
      singleAttempt: false,
    };
    expect(changedSettings(saved, { ...saved, courseCode: "mth101", opensAt: "2026-12-28T08:00:00Z" })).toEqual({});
    expect(changedSettings(saved, { ...saved, title: "Mock exam", closesAt: "2026-12-29T08:00:00.000Z", singleAttempt: true })).toEqual({
      title: "Mock exam",
      closesAt: "2026-12-29T08:00:00.000Z",
      singleAttempt: true,
    });
    expect(changedSettings(saved, { ...saved, courseCode: null, opensAt: null })).toEqual({ courseCode: null, opensAt: null });
  });

  it("turns a saved question back into the edit form's shape", () => {
    const base = { id: "q1", position: 1, subject: "Algebra", prompt: "2x = 18. x?", explanation: "18 / 2." };
    const mcq: AdminQuestion = { ...base, type: "mcq", options: [{ id: "a", text: "6" }, { id: "b", text: "9" }], acceptedAnswers: ["b"] };
    expect(toQuestionInput(mcq)).toEqual({ type: "mcq", subject: "Algebra", prompt: "2x = 18. x?", options: ["6", "9"], correct: 1, explanation: "18 / 2." });
    const short: AdminQuestion = { ...base, type: "short", options: null, acceptedAnswers: ["9", "nine"] };
    expect(toQuestionInput(short)).toEqual({ type: "short", subject: "Algebra", prompt: "2x = 18. x?", accepted: ["9", "nine"], explanation: "18 / 2." });
  });

  it("writes scores as marks and a percentage", () => {
    expect(scoreText(4, 5)).toBe("4/5 (80%)");
    expect(scoreText(2, 3)).toBe("2/3 (67%)");
    expect(scoreText(null, null)).toBeNull();
    expect(scoreText(0, 0)).toBeNull();
  });
});

describe("parsePastedQuestions", () => {
  it("reads multiple-choice and short-answer blocks", () => {
    const text = [
      "1. If 3x + 7 = 22, what is x?",
      "A. 3",
      "B) 5",
      "(C) 7",
      "Answer: B",
      "Explanation: 3x = 15, so x = 5.",
      "",
      "Subject: Indices",
      "Q2. Evaluate 2^3 × 2^2.",
      "Answer: 32; thirty two",
      "Explanation: 2^(3+2) = 2^5.",
      "",
      "",
      "What is 5^0?",
      "a. 0",
      "b. 1",
      "Answer: 1",
      "Explanation: Any non-zero number",
      "to the power 0 is 1.",
    ].join("\r\n");
    const { questions, errors } = parsePastedQuestions(text, "Algebra");
    expect(errors).toEqual([]);
    expect(questions).toEqual([
      { type: "mcq", subject: "Algebra", prompt: "If 3x + 7 = 22, what is x?", options: ["3", "5", "7"], correct: 1, explanation: "3x = 15, so x = 5." },
      { type: "short", subject: "Indices", prompt: "Evaluate 2^3 × 2^2.", accepted: ["32", "thirty two"], explanation: "2^(3+2) = 2^5." },
      // The subject carries on; an answer can be the option's text.
      { type: "mcq", subject: "Indices", prompt: "What is 5^0?", options: ["0", "1"], correct: 1, explanation: "Any non-zero number\nto the power 0 is 1." },
    ]);
  });

  it("keeps a multi-line question and doesn't mistake its lines for options", () => {
    const text = "Read the passage.\nI) It rained.\nWhich is true?\nA. Yes\nB. No\nAnswer: A\nExplanation: It says so.";
    const { questions, errors } = parsePastedQuestions(text, "English");
    expect(errors).toEqual([]);
    expect(questions[0]).toMatchObject({ prompt: "Read the passage.\nI) It rained.\nWhich is true?", options: ["Yes", "No"], correct: 0 });
  });

  it("doesn't strip a number that is part of the question", () => {
    const { questions } = parsePastedQuestions("3.5 rounded down is?\nAnswer: 3\nExplanation: Floor.", "Maths");
    expect(questions[0]).toMatchObject({ prompt: "3.5 rounded down is?" });
  });

  it("names each block it can't use, so nothing half-finished is sent", () => {
    const text = [
      "No answer here\nA. x\nB. y\nExplanation: e",
      "Bad letter\nA. x\nB. y\nAnswer: D\nExplanation: e",
      "One option\nA. x\nAnswer: A\nExplanation: e",
      "No explanation\nAnswer: 4",
      "Fine\nAnswer: 4\nExplanation: e",
    ].join("\n\n");
    const { questions, errors } = parsePastedQuestions(text, "Maths");
    expect(questions).toHaveLength(1);
    expect(errors).toEqual([
      "Question 1: add an Answer: line.",
      "Question 2: the answer must be one of the option letters (A to B).",
      "Question 3: give at least two options (A. and B.), or none for a short-answer question.",
      "Question 4: add an Explanation: line. Members see it after the test.",
    ]);
    expect(parsePastedQuestions("Q\nAnswer: 1\nExplanation: e", "  ").errors).toEqual([
      "Question 1: give it a subject (a Subject: line, or the default subject above).",
    ]);
  });

  it("finds nothing in blank text", () => {
    expect(parsePastedQuestions("  \n\n ", "Maths")).toEqual({ questions: [], errors: [] });
  });
});
