import { createHash, randomInt } from "node:crypto";
import { z } from "zod";

// CBT rules shared by the member and staff routes. Types mirror frontend/lib/cbt/types.ts.

export type CbtKind = "tutorial" | "madrasah";

/**
 * Which roles manage which kind of test. Super admins manage both. `cbt_editor` is for others in
 * the Academic directorate, given by a super admin at /organizer/cbt/access: tutorial tests only.
 */
export const CBT_MANAGERS: Record<CbtKind, readonly string[]> = {
  tutorial: ["director_of_studies", "cbt_editor", "super_admin"],
  madrasah: ["madrasah_coordinator", "super_admin"],
};
/** Who may use the staff routes at all (routes/cbt-admin.ts). Mirrored in frontend/lib/auth/organizer-tools.ts. */
export const CBT_STAFF_ROLES = ["director_of_studies", "madrasah_coordinator", "cbt_editor", "super_admin"] as const;

export const canManage = (roles: readonly string[], kind: CbtKind) => CBT_MANAGERS[kind].some((r) => roles.includes(r));

/** Late answers are accepted this long after the deadline, for the request in flight when time runs out. */
export const SUBMIT_GRACE_MS = 30_000;

/** Leaving the test tab this many times submits the test automatically (enforced in the browser). */
export const MAX_TAB_SWITCHES = 3;

export const MAX_ANSWER_LENGTH = 200;

/** Short answers are compared case- and space-insensitively, as the sample bank did. */
export const normaliseAnswer = (s: string) => s.toLowerCase().replaceAll(/\s+/g, "");

export function isCorrect(type: "mcq" | "short", given: string | null, accepted: readonly string[]) {
  if (given === null || given.trim() === "") return false;
  if (type === "mcq") return accepted.includes(given);
  const g = normaliseAnswer(given);
  return accepted.some((a) => normaliseAnswer(a) === g);
}

/** Unbiased random pick of `count` items, using the CSPRNG so a draw can't be predicted. */
export function drawRandom<T>(items: readonly T[], count: number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a.slice(0, count);
}

/**
 * Shuffles options the same way every time for a given seed (attempt id + question id), so a
 * resumed attempt shows options in the order the member first saw them without storing that order.
 */
export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const a = [...items];
  let counter = 0;
  const next = (bound: number) => {
    const h = createHash("sha256").update(`${seed}:${counter++}`).digest();
    return h.readUInt32BE(0) % bound;
  };
  for (let i = a.length - 1; i > 0; i--) {
    const j = next(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

const isoDate = z.iso.datetime({ offset: true }).transform((s) => new Date(s));

const testFields = {
  title: z.string().trim().min(2).max(120),
  courseCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2,4} ?\d{3}[A-Z]?$/, "Use a course code like MTH101.")
    .nullable()
    .optional(),
  description: z.string().trim().min(1).max(1000),
  opensAt: isoDate.nullable().optional(),
  closesAt: isoDate.nullable().optional(),
  durationMinutes: z.number().int().min(1).max(600),
  questionCount: z.number().int().min(1).max(200),
  singleAttempt: z.boolean().optional(),
};

const windowIsValid = (t: { opensAt?: Date | null; closesAt?: Date | null }) => !t.opensAt || !t.closesAt || t.closesAt > t.opensAt;
const windowIssue = { path: ["closesAt"], message: "The closing time must be after the opening time." };

export const createTestSchema = z
  .object({
    slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lower-case letters, numbers and hyphens.").max(80),
    kind: z.enum(["tutorial", "madrasah"]),
    ...testFields,
  })
  .refine(windowIsValid, windowIssue);

export const updateTestSchema = z
  .object({ ...testFields, isPublished: z.boolean() })
  .partial()
  .refine((t) => Object.values(t).some((v) => v !== undefined), "Change at least one field.")
  .refine(windowIsValid, windowIssue);

const questionText = z.string().trim().min(1).max(2000);
const subject = z.string().trim().min(1).max(60);
const explanation = z.string().trim().min(1).max(2000);

/** A question as staff write it. MCQ options are plain text; ids a, b, c... are assigned here. */
export const questionInputSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("mcq"),
    subject,
    prompt: questionText,
    options: z.array(z.string().trim().min(1).max(300)).min(2).max(8),
    /** Index into options of the correct one. */
    correct: z.number().int().min(0),
    explanation,
  }).refine((q) => q.correct < q.options.length, { path: ["correct"], message: "Must point at one of the options." }),
  z.object({
    type: z.literal("short"),
    subject,
    prompt: questionText,
    accepted: z.array(z.string().trim().min(1).max(MAX_ANSWER_LENGTH)).min(1).max(20),
    explanation,
  }),
]);

export type QuestionInput = z.output<typeof questionInputSchema>;

/** Splits staff input into what members may see and the answer key, which lives in its own table. */
export function toStoredQuestion(q: QuestionInput) {
  if (q.type === "mcq") {
    const options = q.options.map((text, i) => ({ id: String.fromCharCode(97 + i), text }));
    return {
      question: { subject: q.subject, type: q.type, prompt: q.prompt, options },
      key: { acceptedAnswers: [options[q.correct]!.id], explanation: q.explanation },
    };
  }
  return {
    question: { subject: q.subject, type: q.type, prompt: q.prompt, options: null },
    key: { acceptedAnswers: q.accepted, explanation: q.explanation },
  };
}

export const answersSchema = z.record(z.uuid(), z.string().max(MAX_ANSWER_LENGTH)).refine((r) => Object.keys(r).length <= 200, "Too many answers.");

export const saveProgressSchema = z.object({
  answers: answersSchema.default({}),
  tabSwitches: z.number().int().min(0).max(1000).optional(),
});

export const submitSchema = z.object({
  answers: answersSchema.default({}),
  tabSwitches: z.number().int().min(0).max(1000).default(0),
  reason: z.enum(["manual", "time", "tabs"]).default("manual"),
});
