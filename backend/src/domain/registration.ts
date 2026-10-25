import { z } from "zod";
import { faculties, genderValues, isValidMatric, levels, residentialAreas } from "./academics";
import { emailSchema } from "./email";
import { newPasswordSchema } from "./passwords";

// Same rules as frontend/lib/auth/schemas.ts. The backend never trusts the frontend's run of them.

// Letters (any script), combining marks, apostrophes, full stops, hyphens and spaces.
// Rules out markup and control characters that would otherwise end up in emails and admin screens.
const personName = /^[\p{L}\p{M}][\p{L}\p{M}'’. -]*$/u;
const textLabel = /^[\p{L}\p{N}\p{M}'’&.,() -]+$/u;

const collapseSpaces = (s: string) => s.replace(/\s+/g, " ");

export const profileFields = {
  fullName: z
    .string()
    .transform((s) => collapseSpaces(s.trim()))
    .pipe(z.string().min(3, "Enter your full name.").max(120, "That name is too long.").regex(personName, "Use letters only in your name.")),
  faculty: z.enum(faculties, "Choose your faculty."),
  department: z
    .string()
    .transform((s) => collapseSpaces(s.trim()))
    .pipe(z.string().min(2, "Enter your department.").max(100, "That is too long.").regex(textLabel, "Use letters and numbers only.")),
  level: z.enum(levels, "Choose your level."),
  gender: z.enum(genderValues, "Choose one."),
  residentialArea: z.enum(residentialAreas, "Choose where you live."),
};

export const registerSchema = z
  .object({
    ...profileFields,
    email: emailSchema,
    password: newPasswordSchema,
    // Optional: the frontend sends it for UX, the backend only checks it when present.
    confirmPassword: z.string().optional(),
    matricNumber: z
      .string()
      .trim()
      .refine((v) => isValidMatric(v), "Enter your 10-digit matric number, starting with your year of entry (e.g. 2024000000)."),
  })
  .refine((d) => d.confirmPassword === undefined || d.confirmPassword === d.password, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

export type RegisterInput = z.output<typeof registerSchema>;
