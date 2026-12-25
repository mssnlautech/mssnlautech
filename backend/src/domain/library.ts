import { z } from "zod";
import { levels } from "./academics";

// The materials library in the member portal: lecture notes, slides, past questions and
// assignments, shared by members for each course. Verified members (matric confirmed by an admin)
// upload and download freely; signed-up members who aren't verified yet may download a few;
// visitors see titles only. Every upload waits for an Academic directorate reviewer.

export const LIBRARY_MATERIAL_TYPES = ["notes", "slides", "past_question", "assignment"] as const;
export type LibraryMaterialType = (typeof LIBRARY_MATERIAL_TYPES)[number];
export const LIBRARY_MATERIAL_TYPE_LABELS: Record<LibraryMaterialType, string> = {
  notes: "Lecture notes",
  slides: "Slides",
  past_question: "Past questions",
  assignment: "Assignment",
};

export const LIBRARY_SEMESTERS = ["first", "second"] as const;

/**
 * uploading: the row exists, the file hasn't been confirmed. pending: waiting for a reviewer.
 * approved: in the library. rejected: kept for the uploader to see why, never listed.
 */
export const LIBRARY_STATUSES = ["uploading", "pending", "approved", "rejected"] as const;
export type LibraryStatus = (typeof LIBRARY_STATUSES)[number];

/** Slides and scanned past questions run large; anything bigger is usually a video or an archive. */
export const LIBRARY_MAX_FILE_BYTES = 25 * 1024 * 1024;

/** Downloads (distinct materials, so a re-download is free) for a member who isn't verified yet. */
export const LIBRARY_UNVERIFIED_DOWNLOADS = 10;

export const LIBRARY_PAGE_SIZE = 24;

/** The extension decides the type; the file's first bytes must agree (sniffMatches). */
export const LIBRARY_FILE_TYPES = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
} as const;

export type LibraryExtension = keyof typeof LIBRARY_FILE_TYPES;

export const libraryExtension = (filename: string) => /\.([A-Za-z0-9]+)$/.exec(filename.trim())?.[1]?.toLowerCase() ?? "";
export const isLibraryExtension = (ext: string): ext is LibraryExtension => ext in LIBRARY_FILE_TYPES;

/** How many leading bytes sniffMatches needs. */
export const SNIFF_BYTES = 12;

const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0) =>
  bytes.length >= offset + signature.length && signature.every((b, i) => bytes[offset + i] === b);

const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]; // .doc and .ppt
const ZIP = [0x50, 0x4b, 0x03, 0x04]; // .docx and .pptx

/** Whether a file's first bytes look like its extension says. Stops a renamed .html or .exe. */
export function sniffMatches(ext: LibraryExtension, bytes: Uint8Array): boolean {
  switch (ext) {
    case "pdf":
      return startsWith(bytes, PDF);
    case "png":
      return startsWith(bytes, PNG);
    case "jpg":
    case "jpeg":
      return startsWith(bytes, JPEG);
    case "webp":
      return startsWith(bytes, RIFF) && startsWith(bytes, WEBP, 8);
    case "doc":
    case "ppt":
      return startsWith(bytes, OLE);
    case "docx":
    case "pptx":
      return startsWith(bytes, ZIP);
  }
}

/** "csc301", "CSC 301", "csc-301" -> "CSC 301". null if it isn't a course code. */
export function normaliseCourseCode(input: string): string | null {
  const m = /^([A-Za-z]{3,4})[\s-]*(\d{3}[A-Za-z]?)$/.exec(input.trim());
  return m ? `${m[1]!.toUpperCase()} ${m[2]!.toUpperCase()}` : null;
}

/** LAUTECH course numbers start with the level: CSC 301 is a 300 Level course. */
export function levelOfCourse(code: string): (typeof levels)[number] | null {
  const digit = /\d/.exec(code)?.[0];
  const level = digit ? `${digit}00` : "";
  return (levels as readonly string[]).includes(level) ? (level as (typeof levels)[number]) : null;
}

/** "Aisha Bello Musa" -> "Aisha M.": enough to credit the uploader without listing full names. */
export function uploaderDisplayName(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "A member";
  if (words.length === 1) return words[0]!;
  return `${words[0]} ${words.at(-1)![0]!.toUpperCase()}.`;
}

/** Where a material lives in the bucket: by course, then a random name. The original name is in the database. */
export function libraryObjectKey(p: { courseCode: string; random: string; extension: string }) {
  return `library/${p.courseCode.replace(/\s+/g, "-").toLowerCase()}/${p.random}.${p.extension}`;
}

const collapseSpaces = (s: string) => s.replace(/\s+/g, " ").trim();
// Any printable text, but no markup characters or control characters.
const plainText = /^[^\p{C}<>]+$/u;

const courseCode = z
  .string()
  .max(20)
  .transform((v, ctx) => {
    const code = normaliseCourseCode(v);
    if (!code) {
      ctx.addIssue({ code: "custom", message: "Enter the course code, e.g. CSC 301." });
      return z.NEVER;
    }
    return code;
  });

/** 2024/2025: the second year follows the first. */
const academicSession = z
  .string()
  .trim()
  .refine((v) => {
    const m = /^(20\d\d)\/(20\d\d)$/.exec(v);
    return !!m && Number(m[2]) === Number(m[1]) + 1;
  }, "Enter the session like 2024/2025.");

export const libraryUploadSchema = z.object({
  title: z
    .string()
    .transform(collapseSpaces)
    .pipe(z.string().min(3, "Give the material a title.").max(120, "That title is too long.").regex(plainText, "Remove the < and > characters.")),
  courseCode,
  courseTitle: z
    .string()
    .transform(collapseSpaces)
    .pipe(z.string().min(3, "Enter the course title.").max(120, "That course title is too long.").regex(plainText, "Remove the < and > characters.")),
  type: z.enum(LIBRARY_MATERIAL_TYPES, "Choose the kind of material."),
  session: academicSession.optional(),
  semester: z.enum(LIBRARY_SEMESTERS, "Choose the semester.").optional(),
  description: z
    .string()
    .transform(collapseSpaces)
    .pipe(z.string().max(500, "Keep the description under 500 characters.").regex(/^[^\p{C}<>]*$/u, "Remove the < and > characters."))
    .optional(),
  file: z
    .object({
      name: z.string().trim().min(1, "Choose a file.").max(255, "That file name is too long."),
      size: z
        .number()
        .int()
        .min(1, "That file is empty.")
        .max(LIBRARY_MAX_FILE_BYTES, `The file must be ${LIBRARY_MAX_FILE_BYTES / 1024 / 1024} MB or smaller.`),
    })
    .refine((f) => isLibraryExtension(libraryExtension(f.name)), {
      path: ["name"],
      message: "Upload a PDF, Word or PowerPoint file, or a photo (.pdf, .doc, .docx, .ppt, .pptx, .jpg, .png, .webp).",
    }),
});

export type LibraryUploadInput = z.output<typeof libraryUploadSchema>;

export const libraryListQuery = z.object({
  course: courseCode.optional(),
  type: z.enum(LIBRARY_MATERIAL_TYPES).optional(),
  level: z.enum(levels).optional(),
  q: z.string().transform(collapseSpaces).pipe(z.string().max(80)).optional(),
  sort: z.enum(["recent", "downloads"]).default("recent"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});

export const libraryReviewSchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("approve") }),
  z.object({
    decision: z.literal("reject"),
    reason: z
      .string()
      .transform(collapseSpaces)
      .pipe(z.string().min(3, "Say why, so the uploader can fix it.").max(300, "Keep the reason under 300 characters.")),
  }),
]);

/** Escapes LIKE wildcards so a search for "100%" matches the text "100%". */
export const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
