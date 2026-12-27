import { describe, expect, it } from "vitest";
import type { ApiResult } from "@/lib/api/client";
import {
  checkInOutcome,
  fromWatInput,
  likelyDoorEvent,
  parseTicketCode,
  registrationPage,
  registrationState,
  ticketMatches,
  ticketPayload,
  toWatInput,
  type CheckInResponse,
  type SiteEvent,
} from "@/lib/ticketing";

const CODE = "T-0123456789ABCDEF";

describe("parseTicketCode", () => {
  it("reads the code out of a ticket's QR value", () => {
    expect(parseTicketCode(ticketPayload(CODE))).toBe(CODE);
    expect(parseTicketCode(` ${ticketPayload(CODE)}\n`)).toBe(CODE);
    expect(parseTicketCode("mssnlautech:ticket:t-0123456789abcdef")).toBe(CODE);
  });

  it("takes a typed code however it was typed", () => {
    for (const typed of [CODE, "t-0123456789abcdef", "0123456789abcdef", "T0123456789ABCDEF", "T-0123 4567 89AB CDEF"]) {
      expect(parseTicketCode(typed), typed).toBe(CODE);
    }
  });

  it("turns away anything else", () => {
    for (const junk of [
      "",
      "T-",
      "T-0123456789ABCDE",
      "T-0123456789ABCDEF0",
      "T-0123456789ABCDEG",
      "X-0123456789ABCDEF",
      "OTHER:TICKET:T-0123456789ABCDEF",
      "https://mssnlautech.org",
      "MSSNLAUTECH:TICKET:",
    ]) {
      expect(parseTicketCode(junk), junk).toBeNull();
    }
  });
});

describe("Nigerian time in the event form", () => {
  it("shows an ISO time as WAT and reads it back", () => {
    expect(toWatInput("2026-12-30T15:00:00.000Z")).toBe("2026-12-30T16:00");
    expect(toWatInput("2026-12-31T23:30:00.000Z")).toBe("2027-01-01T00:30");
    expect(fromWatInput("2026-12-30T16:00")).toBe("2026-12-30T16:00:00+01:00");
    expect(Date.parse(fromWatInput(toWatInput("2026-06-01T07:45:00.000Z"))!)).toBe(Date.parse("2026-06-01T07:45:00.000Z"));
    expect(fromWatInput("2026-12-30T16:00:30")).toBe("2026-12-30T16:00:30+01:00");
  });

  it("refuses what isn't a date and time", () => {
    for (const bad of ["", "2026-12-30", "16:00", "2026-12-30 16:00", "2026-13-45T99:99"]) expect(fromWatInput(bad), bad).toBeNull();
  });
});

describe("registrationPage", () => {
  const site = (slug: string, more: Partial<SiteEvent> = {}): SiteEvent => ({
    slug,
    title: slug,
    startsAt: "2027-01-03T09:00:00+01:00",
    venue: "Hall",
    requiresRegistration: true,
    externalUrl: null,
    ...more,
  });
  const siteEvents = [site("friday-lecture"), site("summit", { externalUrl: "https://example.org" }), site("usrah", { requiresRegistration: false })];

  it("points to the event's own page when it has a Register button", () => {
    expect(registrationPage("friday-lecture", siteEvents)).toEqual({ href: "/events/friday-lecture" });
  });

  it("says why members can't register from the site otherwise", () => {
    for (const slug of ["summit", "usrah", "no-such-page"]) expect(registrationPage(slug, siteEvents), slug).toHaveProperty("note");
  });
});

describe("registrationState", () => {
  const now = Date.parse("2026-12-27T12:00:00Z");
  it("is open only until the event starts, and only if the PRO hasn't closed it", () => {
    expect(registrationState({ registrationOpen: true, startsAt: "2026-12-28T12:00:00Z" }, now)).toBe("open");
    expect(registrationState({ registrationOpen: false, startsAt: "2026-12-28T12:00:00Z" }, now)).toBe("closed");
    expect(registrationState({ registrationOpen: true, startsAt: "2026-12-27T12:00:00Z" }, now)).toBe("started");
    expect(registrationState({ registrationOpen: false, startsAt: "2026-12-20T12:00:00Z" }, now)).toBe("started");
  });
});

describe("likelyDoorEvent", () => {
  const now = Date.parse("2026-12-27T12:00:00Z");
  const at = (slug: string, startsAt: string) => ({ slug, startsAt });

  it("picks the event under way or coming up next", () => {
    const events = [at("next-week", "2027-01-03T09:00:00Z"), at("this-morning", "2026-12-27T08:00:00Z"), at("last-week", "2026-12-20T09:00:00Z")];
    expect(likelyDoorEvent(events, now)).toBe("this-morning");
    expect(likelyDoorEvent([at("next-week", "2027-01-03T09:00:00Z"), at("tomorrow", "2026-12-28T09:00:00Z")], now)).toBe("tomorrow");
  });

  it("falls back to the latest past event, or nothing", () => {
    expect(likelyDoorEvent([at("older", "2026-11-01T09:00:00Z"), at("yesterday", "2026-12-26T09:00:00Z")], now)).toBe("yesterday");
    expect(likelyDoorEvent([], now)).toBeNull();
  });
});

describe("ticketMatches", () => {
  const ticket = { fullName: "Aisha Bello", matricNumber: "2022000101", code: CODE };
  it("matches every word against the name, matric number and code", () => {
    for (const q of ["", "  ", "aisha", "BELLO aisha", "2022000", "t-0123", "89abcdef", "aisha 2022000101"]) expect(ticketMatches(ticket, q), q).toBe(true);
    for (const q of ["yusuf", "aisha yusuf", "2023"]) expect(ticketMatches(ticket, q), q).toBe(false);
  });
});

describe("checkInOutcome", () => {
  const failure = (code: string, details?: Record<string, string>): ApiResult<CheckInResponse> => ({
    ok: false,
    error: { status: 409, code, message: "Shown as is.", details },
  });

  it("says who was checked in", () => {
    const ok: ApiResult<CheckInResponse> = {
      ok: true,
      status: 200,
      data: {
        ticket: { code: CODE, status: "checked_in", checkedInAt: "2026-12-27T09:42:00.000Z", eventSlug: "e", eventTitle: "E" },
        holder: { fullName: "Aisha Bello", matricNumber: "2022000101", gender: "female" },
      },
    };
    expect(checkInOutcome(CODE, ok)).toEqual({ kind: "checked_in", title: "Checked in", name: "Aisha Bello", detail: "2022000101 · Sister", code: CODE });
  });

  it("says when a used ticket came through, and whose it is", () => {
    const used = checkInOutcome(CODE, failure("already_checked_in", { checkedInAt: "2026-12-27T09:42:00.000Z", fullName: "Aisha Bello" }));
    expect(used).toMatchObject({ kind: "already_checked_in", title: "Already checked in", name: "Aisha Bello" });
    expect(used.detail).toContain("10:42");
    expect(checkInOutcome(CODE, failure("already_checked_in")).detail).toBe("This ticket has been used.");
  });

  it("names the right event for a ticket from another one", () => {
    expect(checkInOutcome(CODE, failure("wrong_event", { eventTitle: "Usrah Night" })).detail).toBe("This ticket is for Usrah Night.");
    expect(checkInOutcome(CODE, failure("wrong_event")).detail).toBe("This ticket is for another event.");
  });

  it("covers unknown, cancelled and unreadable codes, and anything else", () => {
    expect(checkInOutcome(CODE, failure("not_found")).kind).toBe("not_found");
    expect(checkInOutcome(CODE, failure("ticket_cancelled")).kind).toBe("cancelled");
    expect(checkInOutcome(null).kind).toBe("not_a_ticket");
    expect(checkInOutcome(CODE, failure("forbidden"))).toMatchObject({ kind: "failed", detail: "Shown as is." });
  });
});
