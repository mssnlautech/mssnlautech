// Dates are always shown in Nigerian time, whatever the viewer's device timezone.
export const TIME_ZONE = "Africa/Lagos";

export function formatDate(iso: string) {
  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: TIME_ZONE,
  }).format(new Date(iso));
}

export function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: TIME_ZONE,
  }).format(new Date(iso));
}

export function formatTime(date: Date) {
  return new Intl.DateTimeFormat("en-NG", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: TIME_ZONE,
  }).format(date);
}

const dayFormat = new Intl.DateTimeFormat("en-NG", { weekday: "short", day: "numeric", month: "short", timeZone: TIME_ZONE });
const timeFormat = new Intl.DateTimeFormat("en-NG", { hour: "numeric", minute: "2-digit", timeZone: TIME_ZONE });
const dateKey = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }); // YYYY-MM-DD

/** "Sat, 3 Oct · 16:00 to 17:30", or "Mon, 16 Nov to Sun, 22 Nov" for multi-day events. */
export function formatEventWhen(startsAt: string, endsAt?: string) {
  const start = new Date(startsAt);
  if (!endsAt) return `${dayFormat.format(start)} · ${timeFormat.format(start)}`;
  const end = new Date(endsAt);
  if (dateKey.format(start) === dateKey.format(end)) {
    return `${dayFormat.format(start)} · ${timeFormat.format(start)} to ${timeFormat.format(end)}`;
  }
  return `${dayFormat.format(start)} to ${dayFormat.format(end)}`;
}

/** Day number and short month for date tiles, in Nigerian time. */
export function dateTile(iso: string) {
  const d = new Date(iso);
  return {
    day: new Intl.DateTimeFormat("en-NG", { day: "numeric", timeZone: TIME_ZONE }).format(d),
    month: new Intl.DateTimeFormat("en-NG", { month: "short", timeZone: TIME_ZONE }).format(d),
    monthYear: new Intl.DateTimeFormat("en-NG", { month: "long", year: "numeric", timeZone: TIME_ZONE }).format(d),
  };
}
