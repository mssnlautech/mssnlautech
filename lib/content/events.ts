// SAMPLE events. Replaced by the event management system (PRD §3.3) once the
// backend is in place; until then the PRO/Media team edits this list.

export const eventCategories = {
  usrah: "Usrah",
  tutorial: "Academic Tutorials",
  sports: "Sports",
  "jihad-week": "Jihad Week",
  lecture: "Lectures",
} as const;

export type EventCategory = keyof typeof eventCategories;

export type MssnEvent = {
  slug: string;
  title: string;
  category: EventCategory;
  startsAt: string; // ISO date-time with WAT offset
  endsAt?: string;
  venue: string;
  summary: string;
  details?: string[];
  requiresRegistration?: boolean;
};

export const events: MssnEvent[] = [
  {
    slug: "weekly-usrah-2026-10-03",
    title: "Weekly Usrah",
    category: "usrah",
    startsAt: "2026-10-03T16:00:00+01:00",
    endsAt: "2026-10-03T17:30:00+01:00",
    venue: "Central Mosque, LAUTECH",
    summary: "The weekly study circle for all members.",
  },
  {
    slug: "mth101-mock-cbt-2026",
    title: "MTH101 Mock CBT",
    category: "tutorial",
    startsAt: "2026-10-05T10:00:00+01:00",
    endsAt: "2026-10-05T12:00:00+01:00",
    venue: "Online, Member Portal",
    summary: "A timed mock examination for 100 level students ahead of the harmattan semester exams.",
    requiresRegistration: true,
  },
  {
    slug: "inter-faculty-football-2026",
    title: "Inter-Faculty Football Tournament",
    category: "sports",
    startsAt: "2026-10-11T15:30:00+01:00",
    venue: "LAUTECH Sports Complex",
    summary: "Faculty teams compete for the MSSN Cup. Teams register through their Faculty Amir.",
    requiresRegistration: true,
  },
  {
    slug: "annual-public-lecture-2026",
    title: "Annual Public Lecture",
    category: "lecture",
    startsAt: "2026-10-18T10:00:00+01:00",
    endsAt: "2026-10-18T13:00:00+01:00",
    venue: "LAUTECH Main Auditorium",
    summary: "The branch's annual public lecture with a guest scholar, followed by questions and answers.",
    requiresRegistration: true,
  },
  {
    slug: "jihad-week-2026",
    title: "Jihad Week 2026",
    category: "jihad-week",
    startsAt: "2026-11-16T09:00:00+01:00",
    endsAt: "2026-11-22T18:00:00+01:00",
    venue: "Various venues, LAUTECH",
    summary: "A week of lectures, competitions and community programmes.",
  },
];

export function getEvent(slug: string) {
  return events.find((e) => e.slug === slug) ?? null;
}

export function sortedEvents(category?: EventCategory) {
  const list = category ? events.filter((e) => e.category === category) : events;
  return [...list].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/**
 * Splits events into upcoming (soonest first) and past (most recent first).
 * An event counts as past once it has ended, or started if it has no end time.
 */
export function eventTimeline(category?: EventCategory, now = Date.now()) {
  const isPast = (e: MssnEvent) => new Date(e.endsAt ?? e.startsAt).getTime() < now;
  const all = sortedEvents(category);
  return { upcoming: all.filter((e) => !isPast(e)), past: all.filter(isPast).reverse() };
}
