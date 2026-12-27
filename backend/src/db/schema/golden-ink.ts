import { sql } from "drizzle-orm";
import { check, date, index, integer, pgEnum, pgTable, smallint, text, unique, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { pk, randomCode, timestamps, tstz } from "./_shared";

export const goldenInkSubmissionStatusEnum = pgEnum("golden_ink_submission_status", [
  "pending_upload",
  "received",
  "rejected",
  "reviewed",
]);
/** Decided by the entrant's level: 100 Level is "freshers", everyone else "main". Each has its own three questions. */
export const goldenInkCategoryEnum = pgEnum("golden_ink_category", ["freshers", "main"]);
export const goldenInkFileKindEnum = pgEnum("golden_ink_file_kind", ["essay", "first_draft", "admission_letter"]);

/**
 * "This file is the entrant's proof of admission" (since 25 Dec 2026 the Freshers' acceptance fee
 * receipt; before that an admission letter), compared as text: comparing the enum to a label that
 * migration 0017 hasn't added yet is an error in Postgres, and the backend may deploy before the
 * migration runs. Inserts only happen once the new form (which needs the migration) sends a letter.
 */
export const isAdmissionLetter = (kind: AnyPgColumn) => sql`${kind}::text = 'admission_letter'`;
export const goldenInkCertificateStatusEnum = pgEnum("golden_ink_certificate_status", [
  "participant",
  "first_place",
  "second_place",
  "third_place",
]);

/**
 * One entry per person: one per email and one per matric number. A row starts as
 * "pending_upload" and becomes "received" once the essay is confirmed to be in object storage.
 * File bytes live in object storage; only metadata is stored here.
 */
export const goldenInkSubmissions = pgTable(
  "golden_ink_submissions",
  {
    id: pk(),
    name: text("name").notNull(),
    /** Stored lower-case (checked), so the unique index is case-insensitive. Normalise before insert and lookup. */
    email: text("email").notNull(),
    /** Upper-case, no spaces (checked). Normalise before insert and lookup. */
    /** Null only for a Fresher who has no matric number yet. */
    matricNumber: text("matric_number"),
    category: goldenInkCategoryEnum("category").notNull(),
    /** Which of the category's three questions was answered: 1, 2 or 3. */
    question: smallint("question").notNull(),
    /** When the entrant ticked "I confirm this essay was written by me, not AI." */
    originalityConfirmedAt: tstz("originality_confirmed_at").notNull(),
    status: goldenInkSubmissionStatusEnum("status").notNull().default("pending_upload"),
    ...timestamps,
  },
  (t) => [
    unique("golden_ink_submissions_email_key").on(t.email),
    unique("golden_ink_submissions_matric_key").on(t.matricNumber),
    check("golden_ink_submissions_matric_format", sql`${t.matricNumber} ~ '^[A-Z0-9/-]{6,20}$'`),
    check("golden_ink_submissions_question_range", sql`${t.question} between 1 and 3`),
    index("golden_ink_submissions_status_idx").on(t.status),
    check("golden_ink_submissions_email_format", sql`${t.email} = lower(${t.email}) and ${t.email} ~ '^[^[:space:]@]+@[^[:space:]@]+$' and char_length(${t.email}) <= 254`),
    check("golden_ink_submissions_name_length", sql`char_length(${t.name}) between 2 and 120`),
  ],
);

/**
 * A submission's files: the essay and, for Freshers, a screenshot of the acceptance fee receipt
 * (kind "admission_letter", its first name; entries from 24-25 Dec 2026 hold admission letters). "first_draft" is from
 * an earlier draft of the rules and is unused). Metadata only; the object key points into storage.
 */
export const goldenInkFiles = pgTable(
  "golden_ink_files",
  {
    id: pk(),
    submissionId: uuid("submission_id").notNull().references(() => goldenInkSubmissions.id, { onDelete: "cascade" }),
    kind: goldenInkFileKindEnum("kind").notNull(),
    objectKey: text("object_key").notNull(),
    originalFilename: text("original_filename").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    contentType: text("content_type").notNull(),
    ...timestamps,
  },
  (t) => [
    // submission_id leads, so it also serves the FK.
    unique("golden_ink_files_submission_kind_key").on(t.submissionId, t.kind),
    unique("golden_ink_files_object_key_key").on(t.objectKey),
    // Ceiling is a sanity bound; the upload route enforces the real, lower limit.
    check("golden_ink_files_size_range", sql`${t.sizeBytes} between 1 and 26214400`),
    check("golden_ink_files_filename_length", sql`char_length(${t.originalFilename}) between 1 and 255`),
    check("golden_ink_files_object_key_length", sql`char_length(${t.objectKey}) between 1 and 512`),
    check("golden_ink_files_content_type_length", sql`char_length(${t.contentType}) between 1 and 127`),
  ],
);

/** Public verification. Only name, status and issued date are ever shown. */
export const goldenInkCertificates = pgTable(
  "golden_ink_certificates",
  {
    id: pk(),
    /** Printed on the certificate and in its QR code. Random, upper-case: normalise input with upper() before lookup. */
    verificationCode: text("verification_code").notNull().default(randomCode("GI-", 12)),
    submissionId: uuid("submission_id").references(() => goldenInkSubmissions.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    status: goldenInkCertificateStatusEnum("status").notNull().default("participant"),
    issuedOn: date("issued_on").notNull(),
    ...timestamps,
  },
  (t) => [
    unique("golden_ink_certificates_code_key").on(t.verificationCode),
    unique("golden_ink_certificates_submission_key").on(t.submissionId),
    check("golden_ink_certificates_code_format", sql`${t.verificationCode} = upper(${t.verificationCode}) and char_length(${t.verificationCode}) >= 12`),
    check("golden_ink_certificates_name_length", sql`char_length(${t.name}) between 2 and 120`),
  ],
);
