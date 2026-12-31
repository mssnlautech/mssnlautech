import { z } from "zod";
import { phoneSchema } from "./hostel";

// Emergency assistance requests (admin brief §7.2). Sensitive: only the member and the Welfare
// Directorate ever see one, and the audit log records the request id, never its content.

/** Stored and sent as these keys; the portal and the admin dashboard show their own labels. */
export const emergencyTypes = ["financial_hardship", "medical", "accommodation", "bereavement", "other"] as const;
export type EmergencyType = (typeof emergencyTypes)[number];

/** Largest amount a member may ask for, or Welfare approve, in naira. */
export const MAX_EMERGENCY_NAIRA = 1_000_000;

const naira = z
  .number("Enter an amount in naira.")
  .int("Enter whole naira.")
  .min(1, "Enter an amount above ₦0.")
  .max(MAX_EMERGENCY_NAIRA, "That's more than the fund allows.");

export const emergencyRequestSchema = z.object({
  type: z.enum(emergencyTypes, "Choose what kind of help you need."),
  details: z.string().trim().min(20, "Tell Welfare a little more (at least 20 characters).").max(2000, "Keep it under 2,000 characters."),
  /** Optional: many requests are not for a set amount. */
  amountNaira: naira.nullish().transform((v) => v ?? null),
  /** How Welfare reaches them. Stored as +234... */
  phone: phoneSchema,
});

const note = z.string().trim().min(10, "Explain the decision in at least 10 characters.").max(1000, "Keep the note under 1,000 characters.");

/** Welfare's decision. The member reads the note in their portal. Final once saved. */
export const emergencyDecisionSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("approved"), note, amountApprovedNaira: naira.nullish().transform((v) => v ?? null) }),
  z.object({ status: z.literal("declined"), note }),
]);
