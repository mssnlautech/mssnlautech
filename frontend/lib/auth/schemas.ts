// Client-side form checks, for instant feedback only. They mirror the backend's rules
// (backend/docs/auth-api.md); the backend validates everything again and has the last word,
// for example on disposable email domains and very common passwords.

import { z } from "zod";
import { faculties, genderValues, levels, residentialAreas } from "@/lib/content/academics";
import { FULL_NAME_MAX_LENGTH, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, isValidMatric } from "@/lib/auth/config";

// Any provider is accepted, as on the backend.
const email = z.string().trim().toLowerCase().max(254, "Enter a valid email address.").pipe(z.email("Enter a valid email address."));

const newPassword = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters.`)
  .max(PASSWORD_MAX_LENGTH, `Use at most ${PASSWORD_MAX_LENGTH} characters.`);

const passwordsMatch = {
  check: (d: { password: string; confirmPassword: string }) => d.password === d.confirmPassword,
  params: { path: ["confirmPassword"], message: "Passwords do not match." },
};

/** Student details a member can edit on their profile. */
const studentDetails = {
  fullName: z
    .string()
    .trim()
    .min(3, "Enter your full name.")
    .max(FULL_NAME_MAX_LENGTH, "That name is too long.")
    .regex(/^[\p{L}\p{M}' .-]+$/u, "Use letters, spaces, apostrophes, full stops and hyphens only."),
  faculty: z.enum(faculties, "Choose your faculty."),
  department: z
    .string()
    .trim()
    .min(2, "Enter your department.")
    .max(100, "That department name is too long.")
    .regex(/^[\p{L}\p{N}' &.,()-]+$/u, "Use letters, numbers, spaces and ' & . , ( ) - only."),
  level: z.enum(levels, "Choose your level."),
  gender: z.enum(genderValues, "Choose one."),
  residentialArea: z.enum(residentialAreas, "Choose where you live."),
};

export const signInSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password."),
});

export const emailOnlySchema = z.object({ email });

export const registerSchema = z
  .object({
    ...studentDetails,
    email,
    password: newPassword,
    confirmPassword: z.string(),
    matricNumber: z
      .string()
      .trim()
      .refine(isValidMatric, "Enter your 10-digit matric number, starting with your year of entry (e.g. 2024000000)."),
  })
  .refine(passwordsMatch.check, passwordsMatch.params);

export const profileSchema = z.object(studentDetails);

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password."),
    password: newPassword,
    confirmPassword: z.string(),
  })
  .refine(passwordsMatch.check, passwordsMatch.params)
  .refine((d) => d.password !== d.currentPassword, { path: ["password"], message: "Choose a password different from your current one." });

export const resetPasswordSchema = z
  .object({ password: newPassword, confirmPassword: z.string() })
  .refine(passwordsMatch.check, passwordsMatch.params);

export type RegisterField = keyof z.input<typeof registerSchema>;

/** Fields collected in step 1 of sign-up; the rest are in step 2. */
export const registerStepOneFields: RegisterField[] = ["fullName", "email", "password", "confirmPassword"];
