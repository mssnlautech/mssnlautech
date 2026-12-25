import { sql } from "drizzle-orm";
import { check, index, integer, pgEnum, pgTable, text, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { LIBRARY_MATERIAL_TYPES, LIBRARY_MAX_FILE_BYTES, LIBRARY_SEMESTERS, LIBRARY_STATUSES } from "../../domain/library";
import { pk, timestamps, tstz } from "./_shared";
import { levelEnum, members } from "./members";

export const libraryMaterialTypeEnum = pgEnum("library_material_type", LIBRARY_MATERIAL_TYPES);
export const librarySemesterEnum = pgEnum("library_semester", LIBRARY_SEMESTERS);
export const libraryStatusEnum = pgEnum("library_status", LIBRARY_STATUSES);

/**
 * One file in the materials library. Uploaded straight to object storage by the browser; the row
 * says where it is and what it is. Only approved rows are ever listed to other members.
 */
export const libraryMaterials = pgTable(
  "library_materials",
  {
    id: pk(),
    /** Null once the uploader's account is gone; the material stays. */
    uploaderId: uuid("uploader_id").references(() => members.id, { onDelete: "set null" }),
    /** "Aisha M.": a snapshot, so the credit survives a name change and never shows a full name. */
    uploaderName: text("uploader_name").notNull(),
    title: text("title").notNull(),
    /** "CSC 301" (normaliseCourseCode). */
    courseCode: text("course_code").notNull(),
    courseTitle: text("course_title").notNull(),
    /** From the course code (levelOfCourse); null when the code doesn't say. */
    level: levelEnum("level"),
    type: libraryMaterialTypeEnum("type").notNull(),
    /** "2024/2025". */
    session: text("session"),
    semester: librarySemesterEnum("semester"),
    description: text("description"),
    objectKey: text("object_key").notNull(),
    originalFilename: text("original_filename").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    /** SHA-256 of the stored file, worked out by the server once the upload is confirmed. */
    sha256: text("sha256"),
    status: libraryStatusEnum("status").notNull().default("uploading"),
    reviewedBy: uuid("reviewed_by").references(() => members.id, { onDelete: "set null" }),
    reviewedAt: tstz("reviewed_at"),
    rejectionReason: text("rejection_reason"),
    /** Distinct members who downloaded it (one library_downloads row each). */
    downloadsCount: integer("downloads_count").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("library_materials_object_key_key").on(t.objectKey),
    // The library list: approved, by course.
    index("library_materials_status_course_idx").on(t.status, t.courseCode),
    index("library_materials_uploader_idx").on(t.uploaderId),
    // "Already in the library?" when a reviewer opens an upload.
    index("library_materials_course_hash_idx").on(t.courseCode, t.sha256),
    check("library_materials_title_length", sql`char_length(${t.title}) between 3 and 120`),
    check("library_materials_course_code_format", sql`${t.courseCode} ~ '^[A-Z]{3,4} [0-9]{3}[A-Z]?$'`),
    check("library_materials_course_title_length", sql`char_length(${t.courseTitle}) between 3 and 120`),
    check("library_materials_session_format", sql`${t.session} is null or ${t.session} ~ '^20[0-9]{2}/20[0-9]{2}$'`),
    check("library_materials_description_length", sql`${t.description} is null or char_length(${t.description}) <= 500`),
    check("library_materials_size", sql`${t.sizeBytes} between 1 and ${sql.raw(String(LIBRARY_MAX_FILE_BYTES))}`),
    check("library_materials_rejection_reason", sql`(${t.status} = 'rejected') = (${t.rejectionReason} is not null)`),
    check("library_materials_downloads_count", sql`${t.downloadsCount} >= 0`),
  ],
);

/** Who downloaded what: the limit for members not yet verified counts these. */
export const libraryDownloads = pgTable(
  "library_downloads",
  {
    id: pk(),
    materialId: uuid("material_id")
      .notNull()
      .references(() => libraryMaterials.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    createdAt: tstz("created_at").notNull().defaultNow(),
  },
  (t) => [unique("library_downloads_member_material_key").on(t.memberId, t.materialId), index("library_downloads_material_idx").on(t.materialId)],
);
