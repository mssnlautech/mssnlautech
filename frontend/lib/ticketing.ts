// Event ticketing: registration, tickets and the door (backend/src/routes/events.ts). An event's
// page comes from lib/content/events.ts and its ticketing from the backend; the slug links the
// two. Shared by the organizer pages, the scanner and the ticket's QR code.

import type { ApiResult } from "@/lib/api/client";
import { formatEventWhen } from "@/lib/format";

export const TICKET_QR_PREFIX = "MSSNLAUTECH:TICKET:";

/** What a ticket's QR code encodes. */
export function ticketPayload(code: string) {
  return `${TICKET_QR_PREFIX}${code}`;
}

/**
 * The ticket code in a scanned QR value or a typed code, as the backend stores it ("T-" and 16
 * hex characters), or null if there isn't one. Takes the QR value, the code with or without its
 * "T-", in any case and with stray spaces.
 */
export function parseTicketCode(raw: string): string | null {
  let value = raw.replace(/\s+/g, "").toUpperCase();
  if (value.startsWith(TICKET_QR_PREFIX)) value = value.slice(TICKET_QR_PREFIX.length);
  const m = /^(?:T-?)?([0-9A-F]{16})$/.exec(value);
  return m ? `T-${m[1]}` : null;
}

/** The same rule as the backend's event slugs. */
export const EVENT_SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** An event, as GET /api/admin/events lists it. */
export type AdminEvent = {
  slug: string;
  title: string;
  startsAt: string;
  venue: string;
  capacity: number | null;
  registrationOpen: boolean;
  updatedAt: string;
  /** Valid and checked-in tickets: the seats taken. */
  ticketsIssued: number;
  checkedIn: number;
};

export type TicketStatus = "valid" | "checked_in" | "cancelled";

/** A ticket, as GET /api/admin/events/:slug/tickets lists it. */
export type AdminTicket = {
  code: string;
  status: TicketStatus;
  checkedInAt: string | null;
  fullName: string;
  matricNumber: string;
  gender: string;
};

/** What POST /api/admin/tickets/:code/check-in answers. */
export type CheckInResponse = {
  ticket: { code: string; status: TicketStatus; checkedInAt: string | null; eventSlug: string; eventTitle: string };
  holder: { fullName: string; matricNumber: string; gender: string };
};

/** An event in the site's content (lib/content/events.ts), as the organizer pages need it. */
export type SiteEvent = { slug: string; title: string; startsAt: string; venue: string; requiresRegistration: boolean; externalUrl: string | null };

/** Where members register for the event with this slug: its page on the site, or why there is none. */
export function registrationPage(slug: string, siteEvents: SiteEvent[]): { href: string } | { note: string } {
  const page = siteEvents.find((e) => e.slug === slug);
  if (!page) return { note: "No page on the site uses this slug, so members can't register from the site." };
  if (page.externalUrl) return { note: "This event links to its own website, so the site shows no Register button for it." };
  if (!page.requiresRegistration) return { note: "Its page on the site doesn't ask for registration, so it shows no Register button." };
  return { href: `/events/${slug}` };
}

/** "open", or why members can't register: the PRO closed it, or the event has started. */
export function registrationState(event: Pick<AdminEvent, "registrationOpen" | "startsAt">, now = Date.now()) {
  if (Date.parse(event.startsAt) <= now) return "started" as const;
  return event.registrationOpen ? ("open" as const) : ("closed" as const);
}

// Nigeria keeps West Africa Time (UTC+1) all year, with no daylight saving.
const WAT_OFFSET_MS = 3_600_000;

/** An ISO time as a datetime-local value in Nigerian time: "2026-12-30T16:00". */
export function toWatInput(iso: string) {
  return new Date(Date.parse(iso) + WAT_OFFSET_MS).toISOString().slice(0, 16);
}

/** A datetime-local value, read as Nigerian time, as the ISO time the backend takes. null if it isn't one. */
export function fromWatInput(value: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(:\d{2})?$/.exec(value);
  if (!m) return null;
  const iso = `${m[1]}${m[2] ?? ":00"}+01:00`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

/**
 * The event a door is most likely checking people into: the soonest one that started less than
 * 12 hours ago or is still to come; failing that, the latest. null if there are none.
 */
export function likelyDoorEvent(events: Pick<AdminEvent, "slug" | "startsAt">[], now = Date.now()): string | null {
  const byStart = [...events].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const next = byStart.find((e) => Date.parse(e.startsAt) >= now - 12 * 3_600_000);
  return (next ?? byStart.at(-1))?.slug ?? null;
}

/** Whether a ticket matches a search: every word is part of the name, the matric number or the code. */
export function ticketMatches(ticket: Pick<AdminTicket, "fullName" | "matricNumber" | "code">, query: string) {
  const haystack = `${ticket.fullName} ${ticket.matricNumber} ${ticket.code}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

export const genderLabel = (gender: string) => (gender === "female" ? "Sister" : gender === "male" ? "Brother" : "");

export type CheckInOutcome = {
  kind: "checked_in" | "already_checked_in" | "wrong_event" | "not_found" | "cancelled" | "not_a_ticket" | "failed";
  title: string;
  /** The ticket holder, when the backend says who it is. */
  name?: string;
  detail: string;
  code?: string;
};

/** What the door shows for a scanned or typed value: null code means it wasn't a ticket code at all. */
export function checkInOutcome(code: string | null, res?: ApiResult<CheckInResponse>): CheckInOutcome {
  if (!code || !res) return { kind: "not_a_ticket", title: "Not a ticket", detail: "That isn't an MSSN LAUTECH ticket code." };
  if (res.ok) {
    const { holder } = res.data;
    const who = [holder.matricNumber, genderLabel(holder.gender)].filter(Boolean).join(" · ");
    return { kind: "checked_in", title: "Checked in", name: holder.fullName, detail: who, code };
  }
  const { code: error, details } = res.error;
  const text = (key: string) => (typeof details?.[key] === "string" ? (details[key] as string) : undefined);
  if (error === "already_checked_in") {
    const at = text("checkedInAt");
    return { kind: "already_checked_in", title: "Already checked in", name: text("fullName"), detail: at ? `Checked in ${formatEventWhen(at)}.` : "This ticket has been used.", code };
  }
  if (error === "wrong_event") {
    const title = text("eventTitle");
    return { kind: "wrong_event", title: "Wrong event", detail: title ? `This ticket is for ${title}.` : "This ticket is for another event.", code };
  }
  if (error === "not_found") return { kind: "not_found", title: "Ticket not found", detail: "No ticket has this code. Check it and try again.", code };
  if (error === "ticket_cancelled") return { kind: "cancelled", title: "Ticket cancelled", detail: "The holder gave this seat back, so it can't be used.", code };
  return { kind: "failed", title: "Couldn't check in", detail: res.error.message, code };
}
