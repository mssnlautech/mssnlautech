// Countdowns for major dates, shown in the bar above the site header. The bar shows the
// soonest one that hasn't passed; on the day itself it shows `todayMessage`, then it
// disappears. Add future major events here (e.g. Jihad Week, Ramadan).

export type Countdown = {
  id: string;
  title: string;
  /** Moment the countdown reaches zero, ISO date-time with WAT offset. */
  target: string;
  /** Shown for the 24 hours after `target`. */
  todayMessage: string;
  link?: { href: string; label: string };
};

export const countdowns: Countdown[] = [
  {
    id: "resumption-2026",
    title: "Resumption",
    target: "2026-10-05T00:00:00+01:00", // Monday, 5 October 2026
    todayMessage: "Resumption is today. Welcome back to campus!",
    link: { href: "/events", label: "See events" },
  },
  {
    id: "golden-ink-deadline-2026",
    title: "Golden Ink essay deadline",
    target: "2026-12-31T23:59:00+01:00", // matches goldenInk.deadline in lib/content/golden-ink.ts
    todayMessage: "Golden Ink submissions have closed. Judging is under way.",
    link: { href: "/events/golden-ink", label: "See details" },
  },
  {
    id: "mis-1-2027",
    title: "Muslim Innovators Summit",
    target: "2027-03-20T09:00:00+01:00", // PLACEHOLDER: keep in step with the MIS entry in lib/content/events.ts
    todayMessage: "The Muslim Innovators Summit is today. See you in Ogbomoso!",
    link: { href: "https://event.mssnlautech.org", label: "Get tickets" },
  },
];

const DAY_MS = 24 * 60 * 60 * 1000;

/** The countdown to show at `now`, and whether it is counting down or on its day. */
export function activeCountdown(now: Date) {
  const t = now.getTime();
  const sorted = [...countdowns].sort((a, b) => a.target.localeCompare(b.target));
  for (const c of sorted) {
    const target = new Date(c.target).getTime();
    if (t < target) return { countdown: c, phase: "counting" as const, msLeft: target - t };
    if (t < target + DAY_MS) return { countdown: c, phase: "today" as const, msLeft: 0 };
  }
  return null;
}
