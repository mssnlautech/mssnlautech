import { z } from "zod";
import { emailSchema } from "./email";

// Dawrah (3-day programme) attendance and certificate rules.
// Shared across public check-in, CSV import, admin endpoints, and certificate issuance.

export const DAWRAH_TOTAL_DAYS = 3;
/**
 * Certificates unlock at this many days attended. Every registered attendee gets one: registering
 * is checking in on a day, so one day is enough (the rule was 2 of 3 until December 2026).
 */
export const DAWRAH_MIN_DAYS = 1;
/** The same rule as a percentage (1 of 3 = 33%), still sent by the API for older pages. */
export const DAWRAH_THRESHOLD_PERCENT = Math.round((DAWRAH_MIN_DAYS * 100) / DAWRAH_TOTAL_DAYS);
export const DAWRAH_DAY_NUMBERS = [1, 2, 3] as const;

export type DawrahDayNumber = (typeof DAWRAH_DAY_NUMBERS)[number];

export const DAWRAH_ATTENDANCE_SOURCES = ["self", "import", "admin"] as const;
export type DawrahAttendanceSource = (typeof DAWRAH_ATTENDANCE_SOURCES)[number];

const personName = /^[\p{L}\p{M}][\p{L}\p{M}'’. -]*$/u;
const collapseSpaces = (s: string) => s.replace(/\s+/g, " ").trim();

export function normaliseOfficialName(name: string) {
  return collapseSpaces(name.replace(/,/g, " "));
}

/**
 * Normalises Nigerian local/spreadsheet phone numbers and international E.164 numbers
 * into canonical `+<digits>` form (e.g. `0801 234 5678` or `8012345678` -> `+2348012345678`).
 */
export function normalisePhoneNumber(raw: string) {
  let cleaned = raw.trim().replace(/[\s\-().]/g, "");
  if (cleaned.startsWith("00") && cleaned.length > 4) {
    cleaned = `+${cleaned.slice(2)}`;
  }
  if (/^[789]\d{9}$/.test(cleaned)) {
    return `+234${cleaned}`;
  }
  if (/^0[789]\d{9}$/.test(cleaned)) {
    return `+234${cleaned.slice(1)}`;
  }
  if (/^234[789]\d{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  return cleaned;
}

export const dawrahOfficialNameSchema = z
  .string()
  .transform(normaliseOfficialName)
  .pipe(z.string().min(3, "Enter your official name.").max(120, "That name is too long.").regex(personName, "Use letters only in your official name."));

export const dawrahPhoneSchema = z
  .string()
  .transform(normalisePhoneNumber)
  .pipe(z.string().regex(/^\+[1-9]\d{7,14}$/, "Enter a valid phone number (e.g. 08012345678 or +2348012345678)."));

export const dawrahDayNumberSchema = z.coerce.number().int().min(1, "Choose a valid Dawrah day.").max(DAWRAH_TOTAL_DAYS, "Choose a valid Dawrah day.");

export const dawrahCheckInCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9-]{4,32}$/, "Enter a valid check-in code (4-32 letters, numbers or hyphens).");

export const dawrahCheckInSchema = z.object({
  dayNumber: dawrahDayNumberSchema,
  officialName: dawrahOfficialNameSchema,
  email: emailSchema,
  phoneNumber: dawrahPhoneSchema,
  checkInCode: dawrahCheckInCodeSchema,
});

export const dawrahLookupSchema = z.object({
  email: emailSchema,
});

export const dawrahAttendeeRowSchema = z.object({
  officialName: dawrahOfficialNameSchema,
  email: emailSchema,
  phoneNumber: dawrahPhoneSchema,
});

const dawrahImportEmailKeySchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((value) => value.replace(/\s+/g, ""))
  .pipe(z.string().min(1, "Enter an email to identify this attendee.").max(254, "Email is too long."));

export const dawrahCsvAttendeeRowSchema = z.object({
  officialName: dawrahOfficialNameSchema,
  email: dawrahImportEmailKeySchema,
  phoneNumber: z.string().transform((value) => {
    const parsed = dawrahPhoneSchema.safeParse(value);
    return parsed.success ? parsed.data : null;
  }),
});

export const dawrahAdminMarkSchema = z.object({
  officialName: dawrahOfficialNameSchema,
  email: dawrahImportEmailKeySchema,
  phoneNumber: dawrahPhoneSchema.nullable().optional(),
});

export const dawrahCertificateCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^DW-[0-9A-F]{12}$/, "Enter a valid Dawrah certificate ID.");

export function attendancePercent(attendedDays: number, totalDays = DAWRAH_TOTAL_DAYS) {
  if (totalDays <= 0) return 0;
  return Math.round((attendedDays / totalDays) * 100);
}

/** At least DAWRAH_MIN_DAYS days attended. */
export function isCertificateEligible(attendedDays: number, minDays = DAWRAH_MIN_DAYS) {
  return attendedDays >= minDays;
}
