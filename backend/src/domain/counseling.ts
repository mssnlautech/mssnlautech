import { createHmac } from "node:crypto";
import { z } from "zod";

// Counseling threads (admin brief §7.3), the most sensitive data the backend holds.
//
// Anonymous at the database level, not only in the UI: a thread never stores the member's id.
// It stores memberKey(), a keyed hash of the id, so the member can find their own threads while
// someone reading the tables (or a staff route) cannot tell who wrote one. Nothing about a
// member's own counseling actions goes in the audit log either, since that would link the two.
// Staff actions are audited by thread id only, never content.
//
// The key is derived from AUDIT_HMAC_SECRET. Rotating that secret detaches every member from
// their existing threads (Welfare still sees them); the threads themselves are not lost.

export const counselingTopics = ["academic_stress", "family", "faith", "relationships", "mental_health", "financial", "other"] as const;
export type CounselingTopic = (typeof counselingTopics)[number];

/** Only what the member chose to share, so a same-gender counselor can be chosen. */
export const counselorPreferences = ["brother", "sister"] as const;

/** At most this many threads not yet closed per member. */
export const MAX_OPEN_THREADS = 3;

/** The stand-in for a member's id on their threads. 64 hex characters. */
export const memberKey = (secret: string, memberId: string) => createHmac("sha256", secret).update(`counseling-member:${memberId}`).digest("hex");

const messageText = z.string().trim().min(1, "Write a message.").max(3000, "Keep it under 3,000 characters.");

export const threadCreateSchema = z.object({
  topic: z.enum(counselingTopics, "Choose a topic."),
  counselorPreference: z
    .enum(counselorPreferences)
    .nullish()
    .transform((v) => v ?? null),
  message: z.string().trim().min(10, "Tell us a little about it (at least 10 characters).").max(3000, "Keep it under 3,000 characters."),
});

export const messageSchema = z.object({ text: messageText });

/** Welfare's reply, posted as the Directorate. */
export const staffReplySchema = z.object({
  text: z.string().trim().min(10, "Write a reply of at least 10 characters.").max(3000, "Keep the reply under 3,000 characters."),
});

/** Route to a counselor, or close / reopen the thread. One change at a time. */
export const threadUpdateSchema = z.union([
  z.object({ counselorId: z.uuid("Choose a counselor from the list.") }).strict(),
  z.object({ status: z.enum(["closed", "open"]) }).strict(),
]);

const shortText = (min: number, max: number) => z.string().trim().min(min, "Required.").max(max, `At most ${max} characters.`);

export const counselorCreateSchema = z.object({
  name: shortText(3, 120),
  focus: shortText(0, 200).default(""),
  available: z.boolean().default(true),
});

export const counselorUpdateSchema = z
  .object({ name: shortText(3, 120), focus: shortText(0, 200), available: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to change.");
