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

const newPassword = z.string().min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters.`);

const passwordsMatch = {
  check: (d: { password: string; confirmPassword: string }) => d.password === d.confirmPassword,
  params: { path: ["confirmPassword"], message: "Passwords do not match." },
};

/** Student details a member can edit on their profile. */
const studentDetails = {
  fullName: z.string().trim().min(3, "Enter your full name."),
  faculty: z.enum(faculties, "Choose your faculty."),
  department: z.string().trim().min(2, "Enter your department."),
  level: z.enum(levels, "Choose your level."),
  gender: z.enum(genderValues, "Choose one."),
  residentialArea: z.enum(residentialAreas, "Choose where you live."),
};

export const signInSchema = z.object({
  email: schoolEmail,
  password: z.string().min(1, "Enter your password."),
});

export const forgotPasswordSchema = z.object({
  email: schoolEmail,
});

export const registerSchema = z
  .object({
    ...studentDetails,
    email: schoolEmail,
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
  .refine(passwordsMatch.check, passwordsMatch.params);

export type RegisterField = keyof z.input<typeof registerSchema>;

/** Fields collected in step 1 of sign-up; the rest are in step 2. */
export const registerStepOneFields: RegisterField[] = ["fullName", "email", "password", "confirmPassword"];
