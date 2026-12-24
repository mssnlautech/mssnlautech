import { z } from "zod";
import { emailSchema } from "./email";
import { profileFields } from "./registration";

// Golden Ink Essay Competition (2026). Same rules as frontend/lib/content/golden-ink.ts and the
// form in frontend/components/site/golden-ink-form.tsx; the backend never trusts the frontend's run of them.

/** 11:59 pm WAT on 31 December 2026. Entries started after this are refused. */
export const GOLDEN_INK_DEADLINE = new Date("2026-12-31T23:59:00+01:00");

export const GOLDEN_INK_CATEGORIES = ["freshers", "main"] as const;
export const GOLDEN_INK_CATEGORY_LABELS: Record<(typeof GOLDEN_INK_CATEGORIES)[number], string> = {
  freshers: "Freshers (100 Level)",
  main: "Main (200 Level and above)",
};

/** A 2,000-word essay is well under 1 MB in either format; this leaves room for embedded fonts. */
export const GOLDEN_INK_MAX_FILE_BYTES = 5 * 1024 * 1024;

/** PDF or Word. The extension decides; browsers report Word types inconsistently. */
export const GOLDEN_INK_FILE_TYPES = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;

export type GoldenInkExtension = keyof typeof GOLDEN_INK_FILE_TYPES;

/** The admission letter: a screenshot or photo, or the PDF. */
export const GOLDEN_INK_LETTER_TYPES = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  pdf: "application/pdf",
} as const;

export type GoldenInkLetterExtension = keyof typeof GOLDEN_INK_LETTER_TYPES;

export const fileExtension = (filename: string) => /\.([A-Za-z0-9]+)$/.exec(filename.trim())?.[1]?.toLowerCase() ?? "";
const isAllowedExtension = (ext: string): ext is GoldenInkExtension => ext in GOLDEN_INK_FILE_TYPES;
const isLetterExtension = (ext: string): ext is GoldenInkLetterExtension => ext in GOLDEN_INK_LETTER_TYPES;

const fileSize = z
  .number()
  .int()
  .min(1, "That file is empty.")
  .max(GOLDEN_INK_MAX_FILE_BYTES, `The file must be ${GOLDEN_INK_MAX_FILE_BYTES / 1024 / 1024} MB or smaller.`);

/** Upper-case with spaces removed, so "2024 000 123" and "2024000123" are the same entrant. */
export const normaliseMatric = (matric: string) => matric.replace(/\s+/g, "").toUpperCase();

export const goldenInkSubmissionSchema = z.object({
  fullName: profileFields.fullName,
  // Looser than member registration: ODL and fresh students' numbers do not all follow the 10-digit form.
  matricNumber: z
    .string()
    .transform(normaliseMatric)
    .pipe(z.string().regex(/^[A-Z0-9/-]{6,20}$/, "Enter your matric number.")),
  email: emailSchema,
  category: z.enum(GOLDEN_INK_CATEGORIES, "Choose your category."),
  question: z.union([z.literal(1), z.literal(2), z.literal(3)], "Choose the question you answered."),
  confirmOriginal: z.literal(true, "Confirm that you wrote the essay yourself."),
  file: z
    .object({
      name: z.string().trim().min(1, "Choose your essay file.").max(255, "That file name is too long."),
      size: fileSize,
    })
    .refine((f) => isAllowedExtension(fileExtension(f.name)), { path: ["name"], message: "Upload a PDF or Word document (.pdf, .doc or .docx)." }),
  // The form requires it. Optional here only so the form already on the site (which doesn't send
  // one) keeps working until the new form is deployed; make it required after that.
  admissionLetter: z
    .object({
      name: z.string().trim().min(1, "Choose your admission letter.").max(255, "That file name is too long."),
      size: fileSize,
    })
    .refine((f) => isLetterExtension(fileExtension(f.name)), {
      path: ["name"],
      message: "Upload a screenshot or photo (.jpg, .png, .webp, .heic) or a PDF of your admission letter.",
    })
    .optional(),
});

export type GoldenInkSubmissionInput = z.output<typeof goldenInkSubmissionSchema>;

/**
 * Where an entry's file lives in the bucket. Readable, so the bucket can be browsed by category and
 * matric number; the admission letter sits next to the essay with "-admission-letter" added.
 */
export function essayObjectKey(p: { category: string; matricNumber: string; fullName: string; extension: string; random: string; suffix?: "admission-letter" }) {
  const name = p.fullName
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .toLowerCase();
  const matric = p.matricNumber.replace(/[^A-Z0-9]/g, "-");
  return `golden-ink/2026/${p.category}/${matric}-${name || "entrant"}-${p.random}${p.suffix ? `-${p.suffix}` : ""}.${p.extension}`;
}
