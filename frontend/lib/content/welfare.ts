// Emergency assistance and counseling, run by the Welfare Directorate. The option keys match the
// backend's (backend/src/domain/emergency.ts and counseling.ts); change both together. Copy is
// SAMPLE content for Welfare to review.

export const emergencyTypes = [
  { value: "financial_hardship", label: "Financial hardship" },
  { value: "medical", label: "Medical" },
  { value: "accommodation", label: "Accommodation" },
  { value: "bereavement", label: "Bereavement" },
  { value: "other", label: "Something else" },
] as const;

export const emergencyTypeLabel = (value: string) => emergencyTypes.find((t) => t.value === value)?.label ?? "Other";

/** Largest amount a member may ask for, in naira (the backend's MAX_EMERGENCY_NAIRA). */
export const MAX_EMERGENCY_NAIRA = 1_000_000;

export const emergencyNotes = [
  "Only the Welfare Directorate sees your request.",
  "A Welfare officer will call you on the number you give, usually within 2 working days.",
  "In a medical emergency, go to the University Health Centre first, then tell us.",
];

export const counselingTopics = [
  { value: "academic_stress", label: "Academic stress" },
  { value: "family", label: "Family" },
  { value: "faith", label: "Faith & spirituality" },
  { value: "relationships", label: "Relationships" },
  { value: "mental_health", label: "Mental health" },
  { value: "financial", label: "Financial worries" },
  { value: "other", label: "Something else" },
] as const;

export const counselingTopicLabel = (value: string) => counselingTopics.find((t) => t.value === value)?.label ?? "Other";

export const counselorPreferences = [
  { value: "", label: "No preference" },
  { value: "sister", label: "A sister" },
  { value: "brother", label: "A brother" },
] as const;

/** How private counseling is. Matches what the backend actually does (backend/src/domain/counseling.ts). */
export const counselingPrivacy = [
  "Your name, matric number and email are never attached to a conversation. Welfare only sees what you write.",
  "Don't include your name or contact details unless you want Welfare to know who you are.",
  "Replies appear here. We don't email you about them, so check back.",
];

/** Shown on the counseling page. Replace with numbers Welfare confirms. */
export const crisisNote =
  "If you are in danger or thinking of harming yourself, please don't wait for a reply: go to the University Health Centre or call the national emergency number 112 now.";
