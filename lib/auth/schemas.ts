import { z } from "zod";
import { faculties, genderValues, levels, residentialAreas } from "@/lib/content/academics";
import {
  PASSWORD_MIN_LENGTH,
  SCHOOL_EMAIL_DOMAIN,
  isValidMatric,
  schoolEmailRegex,
} from "@/lib/auth/config";

const schoolEmail = z
  .string()
  .trim()
  .toLowerCase()
  .regex(schoolEmailRegex, `Use your school email (ending in ${SCHOOL_EMAIL_DOMAIN}).`);

export const signInSchema = z.object({
  email: schoolEmail,
  password: z.string().min(1, "Enter your password."),
});

export const forgotPasswordSchema = z.object({
  email: schoolEmail,
});

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(3, "Enter your full name."),
    email: schoolEmail,
    password: z.string().min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters.`),
    confirmPassword: z.string(),
    matricNumber: z
      .string()
      .trim()
      .refine(isValidMatric, "Enter your 10-digit matric number, starting with your year of entry (e.g. 2024000000)."),
    faculty: z.enum(faculties, "Choose your faculty."),
    department: z.string().trim().min(2, "Enter your department."),
    level: z.enum(levels, "Choose your level."),
    gender: z.enum(genderValues, "Choose one."),
    residentialArea: z.enum(residentialAreas, "Choose where you live."),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

export type RegisterField = keyof z.input<typeof registerSchema>;

/** Fields collected in step 1 of sign-up; the rest are in step 2. */
export const registerStepOneFields: RegisterField[] = ["fullName", "email", "password", "confirmPassword"];
