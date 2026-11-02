import { sql } from "drizzle-orm";
import { check, index, pgEnum, pgTable, text, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { pk, randomCode, timestamps, tstz } from "./_shared";
import { members } from "./members";

export const hostelRequestStatusEnum = pgEnum("hostel_request_status", ["submitted", "reviewing", "matched", "closed"]);

export const hostelRequests = pgTable(
  "hostel_requests",
  {
    id: pk(),
    reference: text("reference").notNull().default(randomCode("HR-", 10)),
    memberId: uuid("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    preferredArea: text("preferred_area").notNull(),
    roomType: text("room_type").notNull(),
    budgetLabel: text("budget_label").notNull(),
    /**
     * moveIn and contactPhone are required by the API (domain/hostel.ts). They are nullable only
     * because requests from before migration 0004 have neither.
     */
    moveIn: text("move_in"),
    /** WhatsApp number in +234 form; Welfare sends options there. Personal data. */
    contactPhone: text("contact_phone"),
    notes: text("notes"),
    status: hostelRequestStatusEnum("status").notNull().default("submitted"),
    /** Filled by Welfare when matched. */
    matchHostelName: text("match_hostel_name"),
    matchArea: text("match_area"),
    matchContact: text("match_contact"),
    matchedBy: uuid("matched_by").references(() => members.id, { onDelete: "set null" }),
    matchedAt: tstz("matched_at"),
    ...timestamps,
  },
  (t) => [
    unique("hostel_requests_reference_key").on(t.reference),
    // "My latest request".
    index("hostel_requests_member_created_idx").on(t.memberId, t.createdAt.desc()),
    // Welfare's queue.
    index("hostel_requests_status_created_idx").on(t.status, t.createdAt),
    index("hostel_requests_matched_by_idx").on(t.matchedBy),
    // One open request per member: a second one waits until Welfare matches or closes the first.
    uniqueIndex("hostel_requests_one_open_key").on(t.memberId).where(sql`${t.status} in ('submitted', 'reviewing')`),
    check("hostel_requests_contact_phone_format", sql`${t.contactPhone} is null or ${t.contactPhone} ~ '^\\+234[789][01][0-9]{8}$'`),
    check("hostel_requests_move_in_length", sql`${t.moveIn} is null or char_length(${t.moveIn}) between 1 and 40`),
    check("hostel_requests_reference_upper", sql`${t.reference} = upper(${t.reference})`),
    check(
      "hostel_requests_text_length",
      sql`char_length(${t.preferredArea}) between 1 and 100 and char_length(${t.roomType}) between 1 and 100 and char_length(${t.budgetLabel}) between 1 and 100`,
    ),
    check("hostel_requests_notes_length", sql`${t.notes} is null or char_length(${t.notes}) <= 1000`),
    check(
      "hostel_requests_matched_has_match",
      sql`${t.status} <> 'matched' or (${t.matchHostelName} is not null and ${t.matchArea} is not null and ${t.matchContact} is not null and ${t.matchedAt} is not null)`,
    ),
  ],
);
