import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { pk, timestamps, tstz } from "./_shared";
import { members } from "./members";

export const cbtKindEnum = pgEnum("cbt_kind", ["tutorial", "madrasah"]);
export const cbtQuestionTypeEnum = pgEnum("cbt_question_type", ["mcq", "short"]);
export const cbtAttemptStatusEnum = pgEnum("cbt_attempt_status", ["in_progress", "submitted", "expired"]);
export const cbtSubmitReasonEnum = pgEnum("cbt_submit_reason", ["manual", "time", "tabs"]);

export const cbtTests = pgTable(
  "cbt_tests",
  {
    id: pk(),
    slug: text("slug").notNull(),
    kind: cbtKindEnum("kind").notNull(),
    title: text("title").notNull(),
    courseCode: text("course_code"),
    description: text("description").notNull(),
    /** null = practice test, open any time. */
    opensAt: tstz("opens_at"),
    closesAt: tstz("closes_at"),
    durationMinutes: integer("duration_minutes").notNull(),
    /** Questions drawn per attempt from the bank. */
    questionCount: integer("question_count").notNull(),
    /** When true, a member gets exactly one attempt (enforced by cbt_attempts, see there). */
    singleAttempt: boolean("single_attempt").notNull().default(false),
    isPublished: boolean("is_published").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    unique("cbt_tests_slug_key").on(t.slug),
    // Target of the composite FK from cbt_attempts.
    unique("cbt_tests_id_single_attempt_key").on(t.id, t.singleAttempt),
    index("cbt_tests_opens_at_idx").on(t.opensAt),
    check("cbt_tests_slug_format", sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
    check("cbt_tests_duration_range", sql`${t.durationMinutes} between 1 and 600`),
    check("cbt_tests_question_count_range", sql`${t.questionCount} between 1 and 200`),
    check("cbt_tests_window", sql`${t.closesAt} is null or ${t.opensAt} is null or ${t.closesAt} > ${t.opensAt}`),
  ],
);

/** The part of a question the browser may see. Correct answers live in cbt_answer_keys. */
export const cbtQuestions = pgTable(
  "cbt_questions",
  {
    id: pk(),
    testId: uuid("test_id").notNull().references(() => cbtTests.id, { onDelete: "cascade" }),
    subject: text("subject").notNull(),
    type: cbtQuestionTypeEnum("type").notNull(),
    prompt: text("prompt").notNull(),
    /** mcq only: [{ id: "a", text: "..." }, ...] */
    options: jsonb("options").$type<{ id: string; text: string }[]>(),
    position: integer("position").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index("cbt_questions_test_position_idx").on(t.testId, t.position),
    check("cbt_questions_mcq_has_options", sql`${t.type} <> 'mcq' or ${t.options} is not null`),
    check("cbt_questions_prompt_length", sql`char_length(${t.prompt}) between 1 and 2000`),
    check("cbt_questions_options_size", sql`${t.options} is null or pg_column_size(${t.options}) <= 8000`),
  ],
);

/**
 * Correct answers, in their own table so no query that lists or draws questions can leak
 * them by accident (select * on cbt_questions is safe). Only the grader reads this table.
 */
export const cbtAnswerKeys = pgTable(
  "cbt_answer_keys",
  {
    id: pk(),
    questionId: uuid("question_id").notNull().references(() => cbtQuestions.id, { onDelete: "cascade" }),
    /** mcq: the correct option id, e.g. {a}. short: every accepted answer. */
    acceptedAnswers: text("accepted_answers").array().notNull(),
    explanation: text("explanation").notNull(),
    ...timestamps,
  },
  (t) => [
    unique("cbt_answer_keys_question_key").on(t.questionId),
    check("cbt_answer_keys_has_answer", sql`cardinality(${t.acceptedAnswers}) between 1 and 20`),
  ],
);

/**
 * One row per start. expires_at is set by the server at start and is the only deadline the
 * grader honours; nothing the browser sends can extend it.
 */
export const cbtAttempts = pgTable(
  "cbt_attempts",
  {
    id: pk(),
    memberId: uuid("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    testId: uuid("test_id").notNull(),
    /**
     * Copy of cbt_tests.single_attempt, held in sync by the composite FK below (ON UPDATE
     * CASCADE) so it cannot be forged. It lets a partial unique index enforce "one attempt
     * per member per test" for single-attempt tests only.
     */
    singleAttempt: boolean("single_attempt").notNull(),
    status: cbtAttemptStatusEnum("status").notNull().default("in_progress"),
    startedAt: tstz("started_at").notNull().defaultNow(),
    expiresAt: tstz("expires_at").notNull(),
    submittedAt: tstz("submitted_at"),
    submitReason: cbtSubmitReasonEnum("submit_reason"),
    scoreCorrect: integer("score_correct"),
    scoreTotal: integer("score_total"),
    tabSwitches: integer("tab_switches").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      name: "cbt_attempts_test_single_attempt_fk",
      columns: [t.testId, t.singleAttempt],
      foreignColumns: [cbtTests.id, cbtTests.singleAttempt],
    })
      .onDelete("restrict")
      .onUpdate("cascade"),
    uniqueIndex("cbt_attempts_single_per_member_key").on(t.memberId, t.testId).where(sql`${t.singleAttempt}`),
    // Stops start-spamming: one live attempt per member per test.
    uniqueIndex("cbt_attempts_one_open_key").on(t.memberId, t.testId).where(sql`${t.status} = 'in_progress'`),
    index("cbt_attempts_member_started_idx").on(t.memberId, t.startedAt.desc()),
    index("cbt_attempts_test_id_idx").on(t.testId),
    check("cbt_attempts_expiry_after_start", sql`${t.expiresAt} > ${t.startedAt}`),
    check("cbt_attempts_tab_switches_range", sql`${t.tabSwitches} between 0 and 1000`),
    check("cbt_attempts_submitted_complete", sql`${t.status} <> 'submitted' or (${t.submittedAt} is not null and ${t.scoreCorrect} is not null and ${t.scoreTotal} is not null)`),
    check("cbt_attempts_score_range", sql`${t.scoreCorrect} is null or (${t.scoreCorrect} >= 0 and ${t.scoreCorrect} <= ${t.scoreTotal})`),
  ],
);

/** Created at start, one per drawn question, so the grader never trusts a client-sent question list. */
export const cbtAttemptAnswers = pgTable(
  "cbt_attempt_answers",
  {
    id: pk(),
    attemptId: uuid("attempt_id").notNull().references(() => cbtAttempts.id, { onDelete: "cascade" }),
    // RESTRICT: editing a bank must not erase graded history; retire questions instead.
    questionId: uuid("question_id").notNull().references(() => cbtQuestions.id, { onDelete: "restrict" }),
    position: integer("position").notNull(),
    answer: text("answer"),
    isCorrect: boolean("is_correct"),
    ...timestamps,
  },
  (t) => [
    // attempt_id leads both, so they also serve the FK.
    unique("cbt_attempt_answers_attempt_question_key").on(t.attemptId, t.questionId),
    unique("cbt_attempt_answers_attempt_position_key").on(t.attemptId, t.position),
    index("cbt_attempt_answers_question_id_idx").on(t.questionId),
    check("cbt_attempt_answers_answer_length", sql`${t.answer} is null or char_length(${t.answer}) <= 200`),
  ],
);
