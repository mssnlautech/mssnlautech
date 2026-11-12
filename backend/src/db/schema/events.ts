import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgEnum, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { pk, randomCode, timestamps, tstz } from "./_shared";
import { members } from "./members";

export const ticketStatusEnum = pgEnum("ticket_status", ["valid", "checked_in", "cancelled"]);

/** Event metadata for ticketing. Page content stays in frontend/lib/content/events.ts; the slug links the two. */
export const events = pgTable(
  "events",
  {
    id: pk(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    startsAt: tstz("starts_at").notNull(),
    venue: text("venue").notNull(),
    capacity: integer("capacity"),
    /** The PRO can close registration early. It also closes by itself when the event starts. */
    registrationOpen: boolean("registration_open").notNull().default(true),
    ...timestamps,
  },
  (t) => [
    // Plain unique (it is the FK target for tickets); lower-case is enforced by the check.
    unique("events_slug_key").on(t.slug),
    check("events_slug_format", sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
    check("events_capacity_positive", sql`${t.capacity} is null or ${t.capacity} > 0`),
    index("events_starts_at_idx").on(t.startsAt),
  ],
);

export const tickets = pgTable(
  "tickets",
  {
    id: pk(),
    /** What the QR code carries. Random, unguessable, upper-case: normalise input with upper() before lookup. */
    code: text("code").notNull().default(randomCode("T-", 16)),
    memberId: uuid("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    eventSlug: text("event_slug")
      .notNull()
      .references(() => events.slug, { onDelete: "restrict", onUpdate: "cascade" }),
    status: ticketStatusEnum("status").notNull().default("valid"),
    checkedInAt: tstz("checked_in_at"),
    checkedInBy: uuid("checked_in_by").references(() => members.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    unique("tickets_code_key").on(t.code),
    // One ticket per member per event; member_id leads, so it also serves "my tickets".
    unique("tickets_member_event_key").on(t.memberId, t.eventSlug),
    index("tickets_event_slug_idx").on(t.eventSlug),
    index("tickets_checked_in_by_idx").on(t.checkedInBy),
    check("tickets_code_format", sql`${t.code} = upper(${t.code}) and char_length(${t.code}) >= 12`),
    check("tickets_checked_in_has_date", sql`${t.status} <> 'checked_in' or ${t.checkedInAt} is not null`),
  ],
);
