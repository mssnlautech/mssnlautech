import { sql } from "drizzle-orm";
import { boolean, check, date, index, jsonb, pgEnum, pgTable, smallint, text, unique, uuid } from "drizzle-orm/pg-core";
import { DAWRAH_ATTENDANCE_SOURCES, DAWRAH_TOTAL_DAYS } from "../../domain/dawrah";
import { pk, randomCode, timestamps, tstz } from "./_shared";
import { members } from "./members";

export const dawrahAttendanceSourceEnum = pgEnum("dawrah_attendance_source", DAWRAH_ATTENDANCE_SOURCES);

/**
 * The three Dawrah days (Day 1, Day 2, Day 3), seeded by migration 0009.
 * Organisers open/close a day and set its check-in code from the dashboard or CLI.
 */
export const dawrahDays = pgTable(
  "dawrah_days",
  {
    id: pk(),
    dayNumber: smallint("day_number").notNull(),
    title: text("title").notNull(),
    checkInCode: text("check_in_code"),
    isOpen: boolean("is_open").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    unique("dawrah_days_day_number_key").on(t.dayNumber),
    check("dawrah_days_day_number_range", sql`${t.dayNumber} between 1 and ${sql.raw(String(DAWRAH_TOTAL_DAYS))}`),
    check("dawrah_days_title_length", sql`char_length(${t.title}) between 2 and 80`),
    check("dawrah_days_code_format", sql`${t.checkInCode} is null or ${t.checkInCode} ~ '^[A-Z0-9-]{4,32}$'`),
  ],
);

/**
 * Programme-wide settings: a single row (id 1), seeded by migration 0014.
 * certificatesReleasedAt null keeps certificates hidden from attendees (they are still issued,
 * and organisers still see them) until organisers release them after the final day.
 */
export const dawrahSettings = pgTable(
  "dawrah_settings",
  {
    id: smallint("id").primaryKey().default(1),
    certificatesReleasedAt: tstz("certificates_released_at"),
    ...timestamps,
  },
  (t) => [check("dawrah_settings_single_row", sql`${t.id} = 1`)],
);

/**
 * One record per participant, keyed by lower-case email (Gmail).
 * Official name is used directly on the unlocked certificate.
 */
export const dawrahAttendees = pgTable(
  "dawrah_attendees",
  {
    id: pk(),
    officialName: text("official_name").notNull(),
    /** Stored lower-case (checked), so the unique constraint is case-insensitive. */
    email: text("email").notNull(),
    /** Normalised E.164 phone number when provided and valid; CSV imports may omit it. */
    phoneNumber: text("phone_number"),
    ...timestamps,
  },
  (t) => [
    unique("dawrah_attendees_email_key").on(t.email),
    index("dawrah_attendees_phone_idx").on(t.phoneNumber),
    check("dawrah_attendees_name_length", sql`char_length(${t.officialName}) between 3 and 120`),
    check("dawrah_attendees_email_key_format", sql`${t.email} = lower(${t.email}) and ${t.email} !~ '[[:space:]]' and char_length(${t.email}) between 1 and 254`),
    check("dawrah_attendees_phone_format", sql`${t.phoneNumber} is null or ${t.phoneNumber} ~ '^\\+[1-9][0-9]{7,14}$'`),
  ],
);

/**
 * Per-day attendance rows. `present` is toggled instead of deleting rows so the restricted
 * `mssn_app` database role needs no DELETE privilege.
 */
export const dawrahAttendance = pgTable(
  "dawrah_attendance",
  {
    id: pk(),
    attendeeId: uuid("attendee_id").notNull().references(() => dawrahAttendees.id, { onDelete: "cascade" }),
    dayNumber: smallint("day_number").notNull().references(() => dawrahDays.dayNumber, { onDelete: "restrict", onUpdate: "cascade" }),
    present: boolean("present").notNull().default(true),
    source: dawrahAttendanceSourceEnum("source").notNull().default("self"),
    markedBy: uuid("marked_by").references(() => members.id, { onDelete: "set null" }),
    checkedInAt: tstz("checked_in_at").notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [
    unique("dawrah_attendance_attendee_day_key").on(t.attendeeId, t.dayNumber),
    index("dawrah_attendance_day_idx").on(t.dayNumber),
    index("dawrah_attendance_marked_by_idx").on(t.markedBy),
  ],
);

/**
 * Issued automatically once an attendee has attended the minimum number of days (DAWRAH_MIN_DAYS).
 * Public verification exposes only official name, attendance summary, issued date and code.
 */
export const dawrahCertificates = pgTable(
  "dawrah_certificates",
  {
    id: pk(),
    verificationCode: text("verification_code").notNull().default(randomCode("DW-", 12)),
    attendeeId: uuid("attendee_id").notNull().references(() => dawrahAttendees.id, { onDelete: "cascade" }),
    officialName: text("official_name").notNull(),
    attendedDays: smallint("attended_days").notNull(),
    totalDays: smallint("total_days").notNull(),
    issuedOn: date("issued_on").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    ...timestamps,
  },
  (t) => [
    unique("dawrah_certificates_code_key").on(t.verificationCode),
    unique("dawrah_certificates_attendee_key").on(t.attendeeId),
    check("dawrah_certificates_code_format", sql`${t.verificationCode} = upper(${t.verificationCode}) and char_length(${t.verificationCode}) >= 12`),
    check("dawrah_certificates_name_length", sql`char_length(${t.officialName}) between 3 and 120`),
    check("dawrah_certificates_attended_range", sql`${t.attendedDays} between 1 and ${sql.raw(String(DAWRAH_TOTAL_DAYS))}`),
    check("dawrah_certificates_total_range", sql`${t.totalDays} between 1 and ${sql.raw(String(DAWRAH_TOTAL_DAYS))}`),
  ],
);

/**
 * The Dawrah exam (CBT): a single row (id 1), created from the organizer dashboard. Attendees sit
 * it without an account, with the Gmail they used for attendance and exam_code from the hall.
 * When required_for_certificate is set, a certificate also needs a passed attempt.
 */
export const dawrahExam = pgTable(
  "dawrah_exam",
  {
    id: smallint("id").primaryKey().default(1),
    title: text("title").notNull(),
    durationMinutes: smallint("duration_minutes").notNull(),
    passPercent: smallint("pass_percent").notNull(),
    examCode: text("exam_code"),
    isOpen: boolean("is_open").notNull().default(false),
    answersReleased: boolean("answers_released").notNull().default(false),
    requiredForCertificate: boolean("required_for_certificate").notNull().default(true),
    ...timestamps,
  },
  (t) => [
    check("dawrah_exam_single_row", sql`${t.id} = 1`),
    check("dawrah_exam_title_length", sql`char_length(${t.title}) between 2 and 120`),
    check("dawrah_exam_duration_range", sql`${t.durationMinutes} between 1 and 300`),
    check("dawrah_exam_pass_range", sql`${t.passPercent} between 0 and 100`),
    check("dawrah_exam_code_format", sql`${t.examCode} is null or ${t.examCode} ~ '^[A-Z0-9-]{4,32}$'`),
  ],
);

/** Multiple-choice questions of the Dawrah exam. correct_index never leaves the server before answers are released. */
export const dawrahExamQuestions = pgTable(
  "dawrah_exam_questions",
  {
    id: pk(),
    position: smallint("position").notNull(),
    prompt: text("prompt").notNull(),
    options: text("options").array().notNull(),
    correctIndex: smallint("correct_index").notNull(),
    ...timestamps,
  },
  (t) => [
    unique("dawrah_exam_questions_position_key").on(t.position),
    check("dawrah_exam_questions_prompt_length", sql`char_length(${t.prompt}) between 1 and 2000`),
    check("dawrah_exam_questions_options_count", sql`cardinality(${t.options}) between 2 and 5`),
    check("dawrah_exam_questions_correct_range", sql`${t.correctIndex} >= 0 and ${t.correctIndex} < cardinality(${t.options})`),
  ],
);

/**
 * One attempt per attendee. The browser holds a random token (only its hash is stored) to save
 * and submit; starting again with Gmail + exam code resumes the attempt with a new token.
 * deadline_at is set at start and is the only deadline honoured.
 */
export const dawrahExamAttempts = pgTable(
  "dawrah_exam_attempts",
  {
    id: pk(),
    attendeeId: uuid("attendee_id").notNull().references(() => dawrahAttendees.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    /** This attempt's question order (shuffled at start). */
    questionOrder: uuid("question_order").array().notNull(),
    /** questionId -> chosen option index, as last saved. */
    answers: jsonb("answers").$type<Record<string, number>>().notNull().default({}),
    startedAt: tstz("started_at").notNull(),
    deadlineAt: tstz("deadline_at").notNull(),
    submittedAt: tstz("submitted_at"),
    score: smallint("score"),
    total: smallint("total"),
    passed: boolean("passed"),
    ...timestamps,
  },
  (t) => [
    unique("dawrah_exam_attempts_attendee_key").on(t.attendeeId),
    check("dawrah_exam_attempts_deadline_after_start", sql`${t.deadlineAt} > ${t.startedAt}`),
    check(
      "dawrah_exam_attempts_submitted_complete",
      sql`${t.submittedAt} is null or (${t.score} is not null and ${t.total} is not null and ${t.passed} is not null)`,
    ),
  ],
);
