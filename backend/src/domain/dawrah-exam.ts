import { z } from "zod";
import { emailSchema } from "./email";

// The Dawrah exam (CBT): sat without an account by Dawrah attendees, with the Gmail they used for
// attendance and the exam code announced in the hall. One timed attempt each.

/** Saves and submits this late (slow phone networks) still count; after it, what was saved counts. */
export const DAWRAH_EXAM_GRACE_MS = 120_000;
export const DAWRAH_EXAM_MAX_QUESTIONS = 200;
export const DAWRAH_EXAM_MAX_OPTIONS = 5;
const OPTION_LETTERS = ["A", "B", "C", "D", "E"] as const;

export const DAWRAH_EXAM_DEFAULTS = { title: "Dawrah Exam", durationMinutes: 30, passPercent: 50 } as const;

export const dawrahExamCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9-]{4,32}$/, "Enter the exam code announced in the hall (4-32 letters, numbers or hyphens).");

export const dawrahExamStartSchema = z.object({
  email: emailSchema,
  examCode: dawrahExamCodeSchema,
});

export const dawrahExamResultSchema = z.object({
  email: emailSchema,
});

/** questionId -> chosen option index. */
export const dawrahExamAnswersSchema = z
  .record(z.uuid(), z.number().int().min(0).max(DAWRAH_EXAM_MAX_OPTIONS - 1))
  .refine((r) => Object.keys(r).length <= DAWRAH_EXAM_MAX_QUESTIONS, "Too many answers.");

export const dawrahExamAttemptSchema = z.object({
  attemptId: z.uuid(),
  token: z.string().min(20).max(200),
  answers: dawrahExamAnswersSchema,
});

export const dawrahExamSettingsSchema = z.object({
  title: z.string().trim().min(2, "Enter a title.").max(120).optional(),
  durationMinutes: z.number().int().min(1, "At least 1 minute.").max(300, "At most 300 minutes.").optional(),
  passPercent: z.number().int().min(0).max(100, "Pass mark is a percentage (0-100).").optional(),
  examCode: dawrahExamCodeSchema.nullable().optional(),
  isOpen: z.boolean().optional(),
  answersReleased: z.boolean().optional(),
  requiredForCertificate: z.boolean().optional(),
});

export function examPercent(score: number, total: number) {
  return total === 0 ? 0 : Math.round((score * 100) / total);
}

/** Passed when score / total reaches the pass mark exactly or above. An exam with no questions can't be passed. */
export function examPassed(score: number, total: number, passPercent: number) {
  return total > 0 && score * 100 >= passPercent * total;
}

/** Correct answers among the given questions. Answers to questions not in the list don't count. */
export function scoreAnswers(questions: ReadonlyArray<{ id: string; correctIndex: number }>, answers: Record<string, number>) {
  let score = 0;
  for (const q of questions) if (answers[q.id] === q.correctIndex) score++;
  return { score, total: questions.length };
}

export type ParsedExamQuestion = { prompt: string; options: string[]; correctIndex: number };

/**
 * Questions from a CSV (already split into rows): a header row naming "Question", the options
 * ("Option A".."Option E" or "A".."E"; at least A and B) and "Answer" (a letter, or the exact
 * text of the correct option). Rows that can't be used are skipped with a reason.
 */
export function parseExamQuestionRows(rows: string[][]): { questions: ParsedExamQuestion[]; skipped: Array<{ rowNumber: number; reason: string }> } {
  const headerIndex = rows.findIndex((r) => r.some((c) => c.trim() !== ""));
  if (headerIndex === -1) throw new ExamCsvError("The file is empty.");
  const header = rows[headerIndex]!.map((c) => c.trim().toLowerCase());

  const questionCol = header.findIndex((h) => /^(question|questions|prompt)$/.test(h));
  const answerCol = header.findIndex((h) => /^(answer|correct answer|correct|key)$/.test(h));
  const optionCols: Array<{ letter: (typeof OPTION_LETTERS)[number]; col: number }> = [];
  for (const letter of OPTION_LETTERS) {
    const col = header.findIndex((h) => h === letter.toLowerCase() || h === `option ${letter.toLowerCase()}` || h === `option${letter.toLowerCase()}`);
    if (col !== -1) optionCols.push({ letter, col });
  }
  if (questionCol === -1 || answerCol === -1 || optionCols.length < 2) {
    throw new ExamCsvError('The first row must name the columns: "Question", "Option A", "Option B" (up to "Option E") and "Answer".');
  }

  const questions: ParsedExamQuestion[] = [];
  const skipped: Array<{ rowNumber: number; reason: string }> = [];
  for (let i = headerIndex + 1; i < rows.length; i++) {
    const row = rows[i]!;
    const rowNumber = i + 1;
    if (row.every((c) => c.trim() === "")) continue;

    const prompt = (row[questionCol] ?? "").trim();
    if (!prompt) {
      skipped.push({ rowNumber, reason: "No question text." });
      continue;
    }
    if (prompt.length > 2000) {
      skipped.push({ rowNumber, reason: "Question is longer than 2000 characters." });
      continue;
    }
    const present = optionCols
      .map(({ letter, col }) => ({ letter, text: (row[col] ?? "").trim() }))
      .filter((o) => o.text !== "");
    if (present.length < 2) {
      skipped.push({ rowNumber, reason: "Needs at least two options." });
      continue;
    }
    if (present.some((o) => o.text.length > 500)) {
      skipped.push({ rowNumber, reason: "An option is longer than 500 characters." });
      continue;
    }

    const answer = (row[answerCol] ?? "").trim();
    let correctIndex = -1;
    if (/^[A-Ea-e]$/.test(answer)) {
      correctIndex = present.findIndex((o) => o.letter === answer.toUpperCase());
    } else if (answer) {
      correctIndex = present.findIndex((o) => o.text.toLowerCase() === answer.toLowerCase());
    }
    if (correctIndex === -1) {
      skipped.push({ rowNumber, reason: answer ? `Answer "${answer}" doesn't match any option.` : "No answer given." });
      continue;
    }

    if (questions.length >= DAWRAH_EXAM_MAX_QUESTIONS) {
      skipped.push({ rowNumber, reason: `Only the first ${DAWRAH_EXAM_MAX_QUESTIONS} questions are used.` });
      continue;
    }
    questions.push({ prompt, options: present.map((o) => o.text), correctIndex });
  }
  return { questions, skipped };
}

export class ExamCsvError extends Error {}

const examPromptSchema = z.string().trim().min(1, "Enter the question.").max(2000, "At most 2000 characters.");
const examOptionsSchema = z
  .array(z.string().trim().min(1, "Options can't be empty.").max(500, "At most 500 characters per option."))
  .min(2, "Give at least two options.")
  .max(DAWRAH_EXAM_MAX_OPTIONS, `At most ${DAWRAH_EXAM_MAX_OPTIONS} options.`);
const examCorrectIndexSchema = z.number().int().min(0).max(DAWRAH_EXAM_MAX_OPTIONS - 1);

/** One question typed in the organizer dashboard. */
export const dawrahExamQuestionSchema = z
  .object({ prompt: examPromptSchema, options: examOptionsSchema, correctIndex: examCorrectIndexSchema })
  .refine((q) => q.correctIndex < q.options.length, { message: "Mark one of the options as correct.", path: ["correctIndex"] });

export const dawrahExamQuestionPatchSchema = z.object({
  prompt: examPromptSchema.optional(),
  options: examOptionsSchema.optional(),
  correctIndex: examCorrectIndexSchema.optional(),
});
