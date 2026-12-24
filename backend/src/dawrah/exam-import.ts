import { count, eq } from "drizzle-orm";
import { dawrahAttendees, dawrahExam, dawrahExamAttempts, dawrahExamQuestions } from "../db/schema";
import { DAWRAH_EXAM_DEFAULTS, examPassed, type ParsedExamQuestion } from "../domain/dawrah-exam";
import { hashAttemptToken, newAttemptToken } from "./exam";
import { resyncAllDawrahCertificates, type Tx } from "./service";

// Brings an exam taken on Google Forms into the site, as if it had been taken here: the questions
// with their answer key, and each attendee's answers as a submitted attempt. Attendees then see
// their result under "Check my result" and the exam counts towards their certificate.
//
// Input is the responses sheet as CSV (File > Download > CSV in Google Sheets): Timestamp,
// Email Address, Score, the name column, then one column per question, in the form's order.
// The questions (with every option and the correct answer) come separately, in the organiser
// question CSV format, because the responses sheet only shows the options people picked.

export class ExamImportError extends Error {}

export type FormsResponse = {
  /** Row number in the CSV, counting the header as row 1. */
  rowNumber: number;
  submittedAt: Date;
  /** Lower-case, as attendees' Gmail addresses are stored. */
  email: string;
  name: string;
  /** Google's own score ("17 / 20"), to check the answer key against. */
  formsScore: number | null;
  /** Chosen option index per question, or null when left blank. */
  answers: Array<number | null>;
};

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
/** Google Forms puts no number before a question, but organisers often type one ("3. ..."). */
const withoutNumber = (s: string) => clean(s).replace(/^\d{1,3}[.)]\s*/, "");

/**
 * "12/11/2026 9:02:46" as Google Sheets writes it (month first by default) or
 * "2026-12-11 09:02:46", read as local time at the given UTC offset ("+01:00" for Lagos).
 */
export function parseFormsTimestamp(value: string, utcOffset: string, order: "mdy" | "dmy" = "mdy"): Date | null {
  const v = value.trim();
  let y: string, mo: string, d: string, rest: string;
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}:\d{2}(?::\d{2})?)$/.exec(v);
  const iso = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}:\d{2}(?::\d{2})?)$/.exec(v);
  if (slash) {
    [mo, d] = order === "mdy" ? [slash[1]!, slash[2]!] : [slash[2]!, slash[1]!];
    y = slash[3]!;
    rest = slash[4]!;
  } else if (iso) {
    [y, mo, d, rest] = [iso[1]!, iso[2]!, iso[3]!, iso[4]!];
  } else {
    return null;
  }
  if (!/^[+-]\d{2}:\d{2}$/.test(utcOffset)) throw new ExamImportError(`UTC offset must look like +01:00, not "${utcOffset}".`);
  const [h, mi, s = "0"] = rest.split(":");
  // Reject dates that don't exist (31/02) rather than letting Date roll them over.
  const calendar = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  if (calendar.getUTCMonth() !== Number(mo) - 1 || calendar.getUTCDate() !== Number(d) || Number(h) > 23 || Number(mi) > 59 || Number(s) > 59) {
    return null;
  }
  const pad = (n: string) => n.padStart(2, "0");
  const date = new Date(`${y}-${pad(mo)}-${pad(d)}T${pad(h!)}:${pad(mi!)}:${pad(s)}${utcOffset}`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "17 / 20" -> 17. */
function parseFormsScore(value: string | undefined) {
  const m = /^\s*(\d{1,4})\s*\/\s*\d{1,4}\s*$/.exec(value ?? "");
  return m ? Number(m[1]) : null;
}

/**
 * Reads the responses sheet. Every question column must match the questions file, in order, and
 * every answer must be one of that question's options; anything else stops the import, so a
 * wrong file can't be half-imported.
 */
export function parseGoogleFormsResponses(
  rows: string[][],
  questions: ParsedExamQuestion[],
  opts: { utcOffset?: string; dateOrder?: "mdy" | "dmy" } = {},
): FormsResponse[] {
  const utcOffset = opts.utcOffset ?? "+01:00";
  const headerIndex = rows.findIndex((r) => r.some((c) => c.trim() !== ""));
  if (headerIndex === -1) throw new ExamImportError("The responses file is empty.");
  const header = rows[headerIndex]!.map(clean);
  const lower = header.map((h) => h.toLowerCase());

  const timeCol = lower.indexOf("timestamp");
  const emailCol = lower.findIndex((h) => h === "email address" || h === "email");
  const scoreCol = lower.indexOf("score");
  const nameCol = lower.findIndex((h, i) => i !== emailCol && /\bname\b/.test(h));
  if (timeCol === -1 || emailCol === -1 || nameCol === -1) {
    throw new ExamImportError('The responses file needs "Timestamp", "Email Address" and a name column (as Google Forms exports it).');
  }

  const fixed = new Set([timeCol, emailCol, scoreCol, nameCol]);
  const questionCols = header.map((_, i) => i).filter((i) => !fixed.has(i) && header[i] !== "");
  if (questionCols.length !== questions.length) {
    throw new ExamImportError(`The responses file has ${questionCols.length} question column(s), the questions file ${questions.length}.`);
  }
  questionCols.forEach((col, i) => {
    if (withoutNumber(header[col]!).toLowerCase() !== withoutNumber(questions[i]!.prompt).toLowerCase()) {
      throw new ExamImportError(`Question ${i + 1} differs between the files: "${withoutNumber(header[col]!)}" vs "${withoutNumber(questions[i]!.prompt)}".`);
    }
  });

  const responses: FormsResponse[] = [];
  for (let r = headerIndex + 1; r < rows.length; r++) {
    const row = rows[r]!;
    const rowNumber = r + 1;
    if (row.every((c) => c.trim() === "")) continue;

    const submittedAt = parseFormsTimestamp(row[timeCol] ?? "", utcOffset, opts.dateOrder);
    if (!submittedAt) throw new ExamImportError(`Row ${rowNumber}: can't read the timestamp "${row[timeCol] ?? ""}".`);
    const email = clean(row[emailCol] ?? "").toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ExamImportError(`Row ${rowNumber}: "${email}" is not an email address.`);

    const answers = questionCols.map((col, i) => {
      const given = clean(row[col] ?? "");
      if (given === "") return null;
      const options = questions[i]!.options.map(clean);
      let index = options.indexOf(given);
      if (index === -1) index = options.findIndex((o) => o.toLowerCase() === given.toLowerCase());
      if (index === -1) throw new ExamImportError(`Row ${rowNumber}, question ${i + 1}: the answer "${given}" is not one of the question's options.`);
      return index;
    });

    responses.push({
      rowNumber,
      submittedAt,
      email,
      name: clean(row[nameCol] ?? ""),
      formsScore: scoreCol === -1 ? null : parseFormsScore(row[scoreCol]),
      answers,
    });
  }
  if (responses.length === 0) throw new ExamImportError("The responses file has no responses.");
  return responses;
}

export type PlannedAttempt = { attendeeId: string; response: FormsResponse; score: number; total: number; viaAlias: boolean };

export type ExamImportPlan = {
  attempts: PlannedAttempt[];
  /** First responses whose Gmail is not an attendee's (after aliases). */
  unmatched: FormsResponse[];
  /** Later responses from someone already counted: the site allows one attempt, so the first counts. */
  repeats: FormsResponse[];
  /** Where the site's score would differ from Google's: a wrong answer key or option text. */
  scoreMismatches: Array<{ rowNumber: number; formsScore: number; score: number }>;
};

/**
 * Who gets which attempt. aliases maps an email used on the form to the attendee's registered
 * Gmail, for people who used a different address (or mistyped it) on the form.
 */
export function planExamImport(
  responses: FormsResponse[],
  questions: ParsedExamQuestion[],
  attendees: ReadonlyArray<{ id: string; email: string }>,
  aliases: ReadonlyMap<string, string> = new Map(),
): ExamImportPlan {
  const byEmail = new Map(attendees.map((a) => [a.email.toLowerCase(), a.id]));
  for (const [from, to] of aliases) {
    if (!byEmail.has(to.toLowerCase())) throw new ExamImportError(`Alias ${from} -> ${to}: no attendee has the Gmail ${to}.`);
  }

  const ordered = [...responses].sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime() || a.rowNumber - b.rowNumber);
  const seen = new Set<string>();
  const plan: ExamImportPlan = { attempts: [], unmatched: [], repeats: [], scoreMismatches: [] };

  for (const response of ordered) {
    const score = questions.reduce((n, q, i) => n + (response.answers[i] === q.correctIndex ? 1 : 0), 0);
    if (response.formsScore !== null && response.formsScore !== score) {
      plan.scoreMismatches.push({ rowNumber: response.rowNumber, formsScore: response.formsScore, score });
    }

    const alias = aliases.get(response.email);
    const attendeeId = byEmail.get((alias ?? response.email).toLowerCase());
    const who = attendeeId ?? `email:${response.email}`;
    if (seen.has(who)) {
      plan.repeats.push(response);
      continue;
    }
    seen.add(who);
    if (!attendeeId) plan.unmatched.push(response);
    else plan.attempts.push({ attendeeId, response, score, total: questions.length, viaAlias: alias !== undefined });
  }
  return plan;
}

/** Submitted attempt rows, answers keyed by the site's question ids (in the form's order). */
function attemptRows(
  attempts: PlannedAttempt[],
  questionIds: string[],
  exam: { durationMinutes: number; passPercent: number },
  now: Date,
): Array<typeof dawrahExamAttempts.$inferInsert> {
  return attempts.map(({ attendeeId, response, score, total }) => {
    const answers: Record<string, number> = {};
    response.answers.forEach((choice, i) => {
      if (choice !== null) answers[questionIds[i]!] = choice;
    });
    return {
      attendeeId,
      // Nobody holds this token: the attempt is already submitted, so it is never used.
      tokenHash: hashAttemptToken(newAttemptToken()),
      questionOrder: questionIds,
      answers,
      startedAt: response.submittedAt,
      deadlineAt: new Date(response.submittedAt.getTime() + exam.durationMinutes * 60_000),
      submittedAt: response.submittedAt,
      score,
      total,
      passed: examPassed(score, total, exam.passPercent),
      createdAt: now,
      updatedAt: now,
    };
  });
}

export type ExamImportSettings = {
  title?: string;
  /** 0 means taking the exam is enough. */
  passPercent: number;
  /** Let attendees see the correct answers next to theirs under "Check my result". */
  answersReleased: boolean;
  /** false: the score still shows on certificates, but attendance alone earns one. */
  requiredForCertificate: boolean;
  /** The form's time limit; keeps the current one when left out. */
  durationMinutes?: number;
};

/**
 * Writes the import, in the caller's transaction: the exam settings (closed, and required for the
 * certificate unless settings say otherwise), the questions, one submitted attempt per matched attendee, then every certificate
 * re-checked. Refuses if anyone has already started the exam on the site.
 */
export async function applyExamImport(
  tx: Tx,
  input: { questions: ParsedExamQuestion[]; plan: ExamImportPlan; settings: ExamImportSettings; now: Date },
) {
  const { questions, plan, settings, now } = input;
  const [{ n: existingAttempts } = { n: 0 }] = await tx.select({ n: count() }).from(dawrahExamAttempts);
  if (existingAttempts > 0) {
    throw new ExamImportError(`${existingAttempts} attempt(s) already exist on the site. Remove them on the organizer exam page before importing.`);
  }
  // Attendees could have been removed since the plan was made.
  const ids = new Set((await tx.select({ id: dawrahAttendees.id }).from(dawrahAttendees)).map((a) => a.id));
  const missing = plan.attempts.filter((a) => !ids.has(a.attendeeId));
  if (missing.length > 0) throw new ExamImportError(`${missing.length} attendee(s) no longer exist. Run the import again.`);

  const [existing] = await tx.select().from(dawrahExam).where(eq(dawrahExam.id, 1)).for("update");
  const exam = {
    title: settings.title ?? existing?.title ?? DAWRAH_EXAM_DEFAULTS.title,
    durationMinutes: settings.durationMinutes ?? existing?.durationMinutes ?? DAWRAH_EXAM_DEFAULTS.durationMinutes,
    passPercent: settings.passPercent,
    examCode: null,
    isOpen: false,
    answersReleased: settings.answersReleased,
    requiredForCertificate: settings.requiredForCertificate,
    updatedAt: now,
  };
  await tx
    .insert(dawrahExam)
    .values({ id: 1, ...exam })
    .onConflictDoUpdate({ target: dawrahExam.id, set: exam });

  await tx.delete(dawrahExamQuestions);
  const inserted = await tx
    .insert(dawrahExamQuestions)
    .values(questions.map((q, i) => ({ position: i + 1, prompt: q.prompt, options: q.options, correctIndex: q.correctIndex })))
    .returning({ id: dawrahExamQuestions.id, position: dawrahExamQuestions.position });
  const questionIds = inserted.sort((a, b) => a.position - b.position).map((q) => q.id);

  if (plan.attempts.length > 0) {
    await tx.insert(dawrahExamAttempts).values(attemptRows(plan.attempts, questionIds, exam, now));
  }

  await resyncAllDawrahCertificates(tx, now);
  return { questions: questionIds.length, attempts: plan.attempts.length };
}

/**
 * After an import: adds attempts only for attendees who have none yet (say, someone added to the
 * attendance list later), leaving the exam, its questions and every existing attempt as they are.
 * The questions file must be the one already imported.
 */
export async function addMissingExamAttempts(tx: Tx, input: { questions: ParsedExamQuestion[]; plan: ExamImportPlan; now: Date }) {
  const { questions, plan, now } = input;
  const [exam] = await tx.select().from(dawrahExam).where(eq(dawrahExam.id, 1)).for("update");
  if (!exam) throw new ExamImportError("No exam has been imported yet. Run the import without --add-missing first.");
  const existing = (await tx.select().from(dawrahExamQuestions)).sort((a, b) => a.position - b.position);
  const same =
    existing.length === questions.length &&
    existing.every(
      (q, i) =>
        q.prompt === questions[i]!.prompt &&
        q.correctIndex === questions[i]!.correctIndex &&
        q.options.length === questions[i]!.options.length &&
        q.options.every((o, j) => o === questions[i]!.options[j]),
    );
  if (!same) throw new ExamImportError("The questions file differs from the questions already on the site.");
  const questionIds = existing.map((q) => q.id);

  const ids = new Set((await tx.select({ id: dawrahAttendees.id }).from(dawrahAttendees)).map((a) => a.id));
  const taken = new Set((await tx.select({ id: dawrahExamAttempts.attendeeId }).from(dawrahExamAttempts)).map((a) => a.id));
  const toAdd = plan.attempts.filter((a) => ids.has(a.attendeeId) && !taken.has(a.attendeeId));

  if (toAdd.length > 0) {
    await tx.insert(dawrahExamAttempts).values(attemptRows(toAdd, questionIds, exam, now));
    await resyncAllDawrahCertificates(tx, now);
  }
  return { added: toAdd.length, alreadyHad: plan.attempts.length - toAdd.length };
}
