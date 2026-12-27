// The staff side of the CBT: what /api/admin/cbt/* returns and takes, for /organizer/cbt only.
// These shapes carry the answer keys, so nothing under app/portal or components/cbt imports
// this file. The limits copy backend/src/domain/cbt.ts (createTestSchema, updateTestSchema,
// questionInputSchema and CBT_MANAGERS), which decides; keep them in step.

import type { CbtKind } from "@/lib/cbt/types";

/** One test, as GET /api/admin/cbt/tests lists it. `id` is the slug. */
export type AdminTest = {
  id: string;
  kind: CbtKind;
  title: string;
  courseCode: string | null;
  description: string;
  opensAt: string | null;
  closesAt: string | null;
  durationMinutes: number;
  questionCount: number;
  singleAttempt: boolean;
  isPublished: boolean;
  /** Questions in the bank; each attempt draws `questionCount` of them. */
  bankSize: number;
  attempts: number;
};

/** A bank question with its answer key, from GET /api/admin/cbt/tests/:slug. */
export type AdminQuestion = {
  id: string;
  position: number;
  subject: string;
  type: "mcq" | "short";
  prompt: string;
  options: { id: string; text: string }[] | null;
  /** MCQ: the correct option's id. Short: every answer that is marked right. */
  acceptedAnswers: string[];
  explanation: string;
};

/** One row of GET /api/admin/cbt/tests/:slug/attempts, best scores first. */
export type AdminAttempt = {
  id: string;
  status: "in_progress" | "submitted" | "expired";
  startedAt: string;
  submittedAt: string | null;
  submitReason: "manual" | "time" | "tabs" | null;
  correct: number | null;
  total: number | null;
  tabSwitches: number;
  fullName: string;
  matricNumber: string;
  level: string;
  perSubject: { subject: string; correct: number; total: number }[];
};

/** A question as POST .../questions and PUT /api/admin/cbt/questions/:id take it. */
export type QuestionInput =
  | { type: "mcq"; subject: string; prompt: string; options: string[]; correct: number; explanation: string }
  | { type: "short"; subject: string; prompt: string; accepted: string[]; explanation: string };

export const LIMITS = {
  title: 120,
  description: 1000,
  slug: 80,
  durationMinutes: 600,
  questionCount: 200,
  subject: 60,
  prompt: 2000,
  option: 300,
  minOptions: 2,
  maxOptions: 8,
  answer: 200,
  maxAccepted: 20,
  explanation: 2000,
  /** Questions per add call. */
  perAdd: 200,
} as const;

/** Mirrors CBT_MANAGERS: the kinds of test each role may set. */
const MANAGERS: Record<CbtKind, readonly string[]> = {
  tutorial: ["director_of_studies", "cbt_editor", "super_admin"],
  madrasah: ["madrasah_coordinator", "super_admin"],
};

export const KIND_LABELS: Record<CbtKind, string> = { tutorial: "Tutorial", madrasah: "Madrasah" };

/** The kinds of test someone with these roles can create, tutorial first. */
export function manageableKinds(roles: readonly string[]): CbtKind[] {
  return (Object.keys(MANAGERS) as CbtKind[]).filter((kind) => MANAGERS[kind].some((r) => roles.includes(r)));
}

export type TestStatus = "draft" | "scheduled" | "open" | "closed";

export const STATUS_LABELS: Record<TestStatus, string> = { draft: "Draft", scheduled: "Scheduled", open: "Open", closed: "Closed" };

/** Where a test stands for members: not published, not open yet, open, or past its closing time. */
export function testStatus(test: Pick<AdminTest, "isPublished" | "opensAt" | "closesAt">, now: Date): TestStatus {
  if (!test.isPublished) return "draft";
  if (test.closesAt !== null && Date.parse(test.closesAt) <= now.getTime()) return "closed";
  if (test.opensAt !== null && Date.parse(test.opensAt) > now.getTime()) return "scheduled";
  return "open";
}

/** "MTH101" + "Mock CBT" -> "mth101-mock-cbt": a starting point for the test's web address. */
export function suggestSlug(courseCode: string, title: string) {
  return `${courseCode} ${title}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, LIMITS.slug)
    .replace(/-+$/, "");
}

// Times are typed and shown in Nigerian time. Lagos is UTC+1 all year (no daylight saving), so a
// fixed offset is exact, whatever the organizer's device timezone.
const LAGOS_OFFSET_MS = 60 * 60 * 1000;

/** An ISO time as a datetime-local value in Lagos time ("2026-12-28T09:00"), or "" for none. */
export function toLagosInput(iso: string | null) {
  if (!iso) return "";
  return new Date(Date.parse(iso) + LAGOS_OFFSET_MS).toISOString().slice(0, 16);
}

/** A datetime-local value typed in Lagos time, as ISO. Empty means no time (null). */
export function fromLagosInput(value: string): string | null {
  if (!value.trim()) return null;
  const at = Date.parse(`${value.trim()}:00+01:00`);
  return Number.isNaN(at) ? null : new Date(at).toISOString();
}

export type TestSettings = Pick<AdminTest, "title" | "courseCode" | "description" | "opensAt" | "closesAt" | "durationMinutes" | "questionCount" | "singleAttempt">;

/** Only the settings that differ from the test as saved, for PATCH (which audits what changed). */
export function changedSettings(test: TestSettings, next: TestSettings): Partial<TestSettings> {
  const sameTime = (a: string | null, b: string | null) => (a === null || b === null ? a === b : Date.parse(a) === Date.parse(b));
  const sameCode = (a: string | null, b: string | null) => (a ?? "").replace(/\s+/g, "").toUpperCase() === (b ?? "").replace(/\s+/g, "").toUpperCase();
  const out: Partial<TestSettings> = {};
  if (next.title !== test.title) out.title = next.title;
  if (!sameCode(next.courseCode, test.courseCode)) out.courseCode = next.courseCode;
  if (next.description !== test.description) out.description = next.description;
  if (!sameTime(next.opensAt, test.opensAt)) out.opensAt = next.opensAt;
  if (!sameTime(next.closesAt, test.closesAt)) out.closesAt = next.closesAt;
  if (next.durationMinutes !== test.durationMinutes) out.durationMinutes = next.durationMinutes;
  if (next.questionCount !== test.questionCount) out.questionCount = next.questionCount;
  if (next.singleAttempt !== test.singleAttempt) out.singleAttempt = next.singleAttempt;
  return out;
}

/** A saved question back in the shape the edit form and PUT use. */
export function toQuestionInput(q: AdminQuestion): QuestionInput {
  const base = { subject: q.subject, prompt: q.prompt, explanation: q.explanation };
  if (q.type === "short") return { type: "short", ...base, accepted: q.acceptedAnswers };
  const options = q.options ?? [];
  return { type: "mcq", ...base, options: options.map((o) => o.text), correct: Math.max(0, options.findIndex((o) => o.id === q.acceptedAnswers[0])) };
}

export const optionLetter = (index: number) => String.fromCharCode(65 + index);

/** "4/5 (80%)", or null while there is no score yet. */
export function scoreText(correct: number | null, total: number | null) {
  if (correct === null || total === null || total === 0) return null;
  return `${correct}/${total} (${Math.round((correct / total) * 100)}%)`;
}

export const SUBMIT_REASONS: Record<NonNullable<AdminAttempt["submitReason"]>, string> = {
  manual: "Submitted",
  time: "Time ran out",
  tabs: "Left the test tab too often",
};

/**
 * Questions typed or pasted as plain text, one block per question, blocks separated by a blank
 * line:
 *
 *   Subject: Algebra             (optional; applies to this question and the ones after it)
 *   1. If 3x + 7 = 22, what is x?
 *   A. 3
 *   B. 5
 *   Answer: B
 *   Explanation: 3x = 15, so x = 5.
 *
 * With no options it is a short-answer question, and Answer lists every accepted answer
 * separated by semicolons ("32; thirty two"). Nothing is sent unless every block is right.
 */
export function parsePastedQuestions(text: string, defaultSubject: string): { questions: QuestionInput[]; errors: string[] } {
  const questions: QuestionInput[] = [];
  const errors: string[] = [];
  let subject = defaultSubject.trim();
  const blocks = text
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((b) => b.split("\n").map((line) => line.trim()).filter(Boolean))
    .filter((b) => b.length > 0);

  blocks.forEach((lines, index) => {
    const n = index + 1;
    const prompt: string[] = [];
    const options: string[] = [];
    let answer: string | null = null;
    const explanation: string[] = [];
    let last: "prompt" | "option" | "answer" | "explanation" = "prompt";

    for (const line of lines) {
      const keyword = /^(subject|answer|explanation)\s*:\s*(.*)$/i.exec(line);
      const option = new RegExp(`^\\(?${optionLetter(options.length)}[.):]\\s*(.+)$`, "i").exec(line);
      if (keyword) {
        const value = keyword[2]!.trim();
        const key = keyword[1]!.toLowerCase();
        if (key === "subject") subject = value;
        else if (key === "answer") {
          answer = value;
          last = "answer";
        } else {
          explanation.push(value);
          last = "explanation";
        }
      } else if (option && prompt.length > 0 && last !== "explanation" && answer === null) {
        options.push(option[1]!);
        last = "option";
      } else if (last === "option") {
        options[options.length - 1] += ` ${line}`;
      } else if (last === "explanation") {
        explanation.push(line);
      } else if (last === "answer") {
        answer = `${answer} ${line}`;
      } else {
        prompt.push(prompt.length === 0 ? line.replace(/^(?:q(?:uestion)?\s*)?\d+\s*[.):]\s+/i, "") : line);
      }
    }

    const problem = (message: string) => errors.push(`Question ${n}: ${message}`);
    const promptText = prompt.join("\n").trim();
    const explanationText = explanation.join("\n").trim();
    if (!subject) return problem("give it a subject (a Subject: line, or the default subject above).");
    if (subject.length > LIMITS.subject) return problem(`the subject must be ${LIMITS.subject} characters or fewer.`);
    if (!promptText) return problem("the question text is missing.");
    if (promptText.length > LIMITS.prompt) return problem(`the question must be ${LIMITS.prompt} characters or fewer.`);
    if (!answer) return problem("add an Answer: line.");
    if (!explanationText) return problem("add an Explanation: line. Members see it after the test.");
    if (explanationText.length > LIMITS.explanation) return problem(`the explanation must be ${LIMITS.explanation} characters or fewer.`);

    const given = (answer as string).trim();
    if (options.length === 0) {
      const accepted = given.split(";").map((a) => a.trim()).filter(Boolean);
      if (accepted.length === 0) return problem("add an Answer: line.");
      if (accepted.length > LIMITS.maxAccepted) return problem(`list at most ${LIMITS.maxAccepted} accepted answers.`);
      if (accepted.some((a) => a.length > LIMITS.answer)) return problem(`each accepted answer must be ${LIMITS.answer} characters or fewer.`);
      questions.push({ type: "short", subject, prompt: promptText, accepted, explanation: explanationText });
      return;
    }
    if (options.length < LIMITS.minOptions) return problem("give at least two options (A. and B.), or none for a short-answer question.");
    if (options.length > LIMITS.maxOptions) return problem(`give at most ${LIMITS.maxOptions} options (A to H).`);
    if (options.some((o) => o.length > LIMITS.option)) return problem(`each option must be ${LIMITS.option} characters or fewer.`);
    const byLetter = /^\(?([a-h])\)?\.?$/i.exec(given);
    const correct = byLetter
      ? byLetter[1]!.toUpperCase().charCodeAt(0) - 65
      : options.findIndex((o) => o.toLowerCase() === given.toLowerCase());
    if (correct < 0 || correct >= options.length) {
      return problem(`the answer must be one of the option letters (A to ${optionLetter(options.length - 1)}).`);
    }
    questions.push({ type: "mcq", subject, prompt: promptText, options, correct, explanation: explanationText });
  });

  if (questions.length + errors.length > LIMITS.perAdd) errors.push(`Add at most ${LIMITS.perAdd} questions at a time.`);
  return { questions, errors };
}
