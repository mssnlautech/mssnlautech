// Hostel finder, run by the Welfare Directorate. All copy and option lists are SAMPLE
// content for Welfare to review (room types and budget bands especially).

import { residentialAreas } from "@/lib/content/academics";

export const hostelCta = {
  anchor: "hostels",
  eyebrow: "Welfare",
  title: "Need a hostel? MSSN can help",
  body: "The Welfare Directorate keeps a verified list of hostels around campus. Tell us what you need and we'll connect you with safe, affordable accommodation in a Muslim-friendly environment.",
  points: ["Verified landlords and hostels", "Separate options for brothers and sisters", "Help for fresh students settling in"],
  action: { href: "/portal/hostel", label: "Get a hostel" },
  learnMore: { href: "/directorate/welfare#hostels", label: "How it works" },
};

// Off-campus areas the directory covers.
export const hostelAreas = residentialAreas.filter((a) => a !== "On-campus hostel" && a !== "Other");

export const NO_AREA_PREFERENCE = "No preference";
export const preferredAreas = [...hostelAreas, NO_AREA_PREFERENCE] as const;

export const roomTypes = ["Single room", "Self-contain", "Room and parlour", "Shared room"] as const;

// Rent per academic session, in naira.
export const budgetBands = [
  { value: "under-100k", label: "Under ₦100,000" },
  { value: "100k-200k", label: "₦100,000 – ₦200,000" },
  { value: "200k-350k", label: "₦200,000 – ₦350,000" },
  { value: "over-350k", label: "Above ₦350,000" },
] as const;

export const moveInOptions = [
  { value: "asap", label: "As soon as possible" },
  { value: "within-month", label: "Within a month" },
  { value: "next-session", label: "Before next session" },
] as const;

/** What happens after a member submits a request, shown on the portal page. */
export const hostelSteps = [
  { title: "Tell us what you need", body: "Share your preferred area, room type and budget." },
  { title: "Welfare reviews", body: "A Welfare officer checks verified hostels that fit, usually within 3 working days." },
  { title: "Get matched", body: "We send you options with the landlord's contact on WhatsApp. Always inspect before paying." },
];
