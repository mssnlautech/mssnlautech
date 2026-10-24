// SAMPLE events. Replaced by the event management system (PRD §3.3) once the
// backend is in place; until then the PRO/Media team edits this list.

export const eventCategories = {
  usrah: "Usrah",
  tutorial: "Academic Tutorials",
  sports: "Sports",
  "jihad-week": "Jihad Week",
  "orientation-week": "Orientation Week",
  lecture: "Lectures",
  summit: "Summits & Conferences",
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
  /** Set for events with their own website: the card links there and no page is built here. */
  externalUrl?: string;
};

/** A programme that runs every week, so it has a day and time instead of a date. */
export type WeeklyProgramme = {
  slug: string;
  title: string;
  category?: EventCategory;
  day?: string; // e.g. "Wednesday"; omitted when the day isn't published
  time: string; // e.g. "16:00 to 17:30" or "After Solatul Zuhr"
  venue?: string;
  summary: string;
};

export const weeklyProgrammes: WeeklyProgramme[] = [
  {
    slug: "weekly-usrah",
    title: "Weekly Usrah",
    category: "usrah",
    day: "Sunday",
    time: "After Solatul Asr",
    venue: "Central Mosque, LAUTECH",
    summary: "The weekly study circle for all members.",
  },
  {
    slug: "kith-and-kin",
    title: "Kith and Kin",
    day: "Wednesday",
    time: "After Solatul Zuhr",
    venue: "Central Mosque, LAUTECH",
    summary: "A weekly gathering of members every Wednesday after Solatul Zuhr.",
  },
];

export function weeklyProgrammesIn(category?: EventCategory) {
  return category ? weeklyProgrammes.filter((p) => p.category === category) : weeklyProgrammes;
}

export const events: MssnEvent[] = [
  {
    slug: "muslim-innovators-summit-2027",
    title: "Muslim Innovators Summit (MIS 1.0)",
    category: "summit",
    // PLACEHOLDER date and times: event.mssnlautech.org still shows 21 March 2026. Confirm with the MIS team.
    startsAt: "2027-03-20T09:00:00+01:00",
    endsAt: "2027-03-20T18:00:00+01:00",
    venue: "Ogbomoso (exact venue shared with ticket holders)",
    summary:
      "The founding edition of the Muslim Innovators Summit: a day of talks, panels and a buildathon for Muslim founders, engineers and builders in tech. 150 seats, one room.",
    requiresRegistration: true,
    externalUrl: "https://event.mssnlautech.org",
  },
];

/** Events that get their own page under /events (the rest link to their own websites). */
export const eventPages = events.filter((e) => !e.externalUrl);

export function getEvent(slug: string) {
  return eventPages.find((e) => e.slug === slug) ?? null;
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
