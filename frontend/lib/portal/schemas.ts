// Client-side checks for the portal's welfare forms, for instant feedback only. They mirror the
// backend's rules (backend/src/domain/hostel.ts, emergency.ts, counseling.ts), which have the
// last word.

import { z } from "zod";
import { budgetBands, moveInOptions, preferredAreas, roomTypes } from "@/lib/content/hostels";
import { MAX_EMERGENCY_NAIRA, counselingTopics, emergencyTypes } from "@/lib/content/welfare";

const values = <T extends readonly { value: string }[]>(opts: T) => opts.map((o) => o.value) as [T[number]["value"], ...T[number]["value"][]];

/** 0803 123 4567, +234 803 123 4567, 234-803-...: the backend stores +234... */
const nigerianMobile = z
  .string()
  .trim()
  .refine((v) => /^(?:\+?234|0)[789][01]\d{8}$/.test(v.replace(/[\s\-()]/g, "")), "Enter a Nigerian mobile number, e.g. 0803 123 4567.");

export const hostelRequestSchema = z.object({
  preferredArea: z.enum(preferredAreas, "Choose an area."),
  roomType: z.enum(roomTypes, "Choose a room type."),
  budget: z.enum(values(budgetBands), "Choose a budget."),
  moveIn: z.enum(values(moveInOptions), "Choose when you need it."),
  whatsapp: nigerianMobile,
  notes: z
    .string()
    .trim()
    .max(500, "Keep it under 500 characters.")
    .transform((v) => v || undefined),
});

export const emergencyRequestSchema = z.object({
  type: z.enum(values(emergencyTypes), "Choose what kind of help you need."),
  details: z.string().trim().min(20, "Tell Welfare a little more (at least 20 characters).").max(2000, "Keep it under 2,000 characters."),
  amountNaira: z
    .string()
    .trim()
    .transform((v) => v.replace(/[₦,\s]/g, ""))
    .refine((v) => v === "" || /^\d+$/.test(v), "Enter whole naira, e.g. 15000.")
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((v) => v === null || (v >= 1 && v <= MAX_EMERGENCY_NAIRA), `Enter an amount between ₦1 and ₦${MAX_EMERGENCY_NAIRA.toLocaleString("en-NG")}.`),
  phone: nigerianMobile,
});

export const counselingThreadSchema = z.object({
  topic: z.enum(values(counselingTopics), "Choose a topic."),
  counselorPreference: z
    .enum(["", "brother", "sister"])
    .default("")
    .transform((v) => v || null),
  message: z.string().trim().min(10, "Tell us a little about it (at least 10 characters).").max(3000, "Keep it under 3,000 characters."),
});

export const counselingMessageSchema = z.object({
  text: z.string().trim().min(1, "Write a message.").max(3000, "Keep it under 3,000 characters."),
});
