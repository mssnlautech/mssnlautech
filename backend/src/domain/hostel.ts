import { z } from "zod";
import { residentialAreas } from "./academics";

// Values the backend enforces for hostel requests. Kept in step by hand with
// frontend/lib/content/hostels.ts (still SAMPLE lists for Welfare to review).

export const NO_AREA_PREFERENCE = "No preference";
export const preferredAreas: readonly string[] = [
  ...residentialAreas.filter((a) => a !== "On-campus hostel" && a !== "Other"),
  NO_AREA_PREFERENCE,
];

export const roomTypes = ["Single room", "Self-contain", "Room and parlour", "Shared room"] as const;

/** Rent per academic session. The label is what gets stored, so Welfare sees the band as the member did. */
export const budgetBands = [
  { value: "under-100k", label: "Under ₦100,000" },
  { value: "100k-200k", label: "₦100,000 – ₦200,000" },
  { value: "200k-350k", label: "₦200,000 – ₦350,000" },
  { value: "over-350k", label: "Above ₦350,000" },
] as const;

export const moveInOptions = ["asap", "within-month", "next-session"] as const;

const budgetValues: readonly string[] = budgetBands.map((b) => b.value);
const oneOf = (values: readonly string[], message: string) => z.string().refine((v) => values.includes(v), message);
export const budgetLabel = (value: string) => budgetBands.find((b) => b.value === value)?.label ?? value;

/**
 * A Nigerian mobile number in any common form (0803 123 4567, +234 803 123 4567, 234-803-...),
 * returned as +2348031234567. Spaces, dashes and brackets are ignored.
 */
export function normaliseNigerianMobile(input: string): string | null {
  const digits = input.replace(/[\s\-()]/g, "");
  const m = /^(?:\+?234|0)([789][01]\d{8})$/.exec(digits);
  return m ? `+234${m[1]}` : null;
}

export const phoneSchema = z
  .string()
  .max(30)
  .transform((v, ctx) => {
    const phone = normaliseNigerianMobile(v);
    if (!phone) {
      ctx.addIssue({ code: "custom", message: "Enter a Nigerian mobile number, e.g. 0803 123 4567." });
      return z.NEVER;
    }
    return phone;
  });

export const hostelRequestSchema = z.object({
  preferredArea: oneOf(preferredAreas, "Choose an area."),
  roomType: z.enum(roomTypes, "Choose a room type."),
  budget: oneOf(budgetValues, "Choose a budget."),
  moveIn: z.enum(moveInOptions, "Choose when you need it."),
  whatsapp: phoneSchema,
  notes: z
    .string()
    .trim()
    .max(500, "Keep it under 500 characters.")
    .optional()
    .transform((v) => (v ? v : null)),
});

const shortText = (max: number) => z.string().trim().min(1, "Required.").max(max, `At most ${max} characters.`);

/** Welfare's update to a request. A match must say where and whom to contact. */
export const hostelUpdateSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("reviewing") }),
  z.object({
    status: z.literal("matched"),
    match: z.object({ hostelName: shortText(100), area: shortText(100), contact: shortText(200) }),
  }),
  z.object({ status: z.literal("closed") }),
]);
