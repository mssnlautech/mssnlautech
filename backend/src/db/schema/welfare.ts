import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgEnum, pgTable, text, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { counselingTopics, counselorPreferences } from "../../domain/counseling";
import { emergencyTypes } from "../../domain/emergency";
import { pk, randomCode, timestamps, tstz } from "./_shared";
import { members } from "./members";

// Emergency assistance and counseling (admin brief §7.2, §7.3). Hostel requests live in hostel.ts.

// ---- Emergency assistance ---------------------------------------------------------------

export const emergencyTypeEnum = pgEnum("emergency_type", emergencyTypes);
export const emergencyRequestStatusEnum = pgEnum("emergency_request_status", ["pending", "approved", "declined"]);

export const emergencyRequests = pgTable(
  "emergency_requests",
  {
    id: pk(),
    reference: text("reference").notNull().default(randomCode("EMG-", 10)),
    memberId: uuid("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    type: emergencyTypeEnum("type").notNull(),
    /** The member's own account of what they need. Personal data. */
    details: text("details").notNull(),
    amountRequestedKobo: integer("amount_requested_kobo"),
    /** +234 form; Welfare calls them on it. Personal data. */
    contactPhone: text("contact_phone").notNull(),
    status: emergencyRequestStatusEnum("status").notNull().default("pending"),
    /** Welfare's reason, shown to the member. */
    decisionNote: text("decision_note"),
    amountApprovedKobo: integer("amount_approved_kobo"),
    decidedBy: uuid("decided_by").references(() => members.id, { onDelete: "set null" }),
    decidedAt: tstz("decided_at"),
    ...timestamps,
  },
  (t) => [
    unique("emergency_requests_reference_key").on(t.reference),
    index("emergency_requests_member_created_idx").on(t.memberId, t.createdAt.desc()),
    index("emergency_requests_status_created_idx").on(t.status, t.createdAt),
    index("emergency_requests_decided_by_idx").on(t.decidedBy),
    // One pending request per member; another can follow once Welfare decides.
    uniqueIndex("emergency_requests_one_pending_key").on(t.memberId).where(sql`${t.status} = 'pending'`),
    check("emergency_requests_reference_upper", sql`${t.reference} = upper(${t.reference})`),
    check("emergency_requests_contact_phone_format", sql`${t.contactPhone} ~ '^\\+234[789][01][0-9]{8}$'`),
    check("emergency_requests_details_length", sql`char_length(${t.details}) between 20 and 2000`),
    check("emergency_requests_note_length", sql`${t.decisionNote} is null or char_length(${t.decisionNote}) between 10 and 1000`),
    check(
      "emergency_requests_amounts",
      sql`(${t.amountRequestedKobo} is null or ${t.amountRequestedKobo} between 100 and 100000000) and (${t.amountApprovedKobo} is null or ${t.amountApprovedKobo} between 100 and 100000000)`,
    ),
    check(
      "emergency_requests_decided",
      sql`(${t.status} = 'pending' and ${t.decisionNote} is null and ${t.decidedAt} is null and ${t.amountApprovedKobo} is null) or (${t.status} <> 'pending' and ${t.decisionNote} is not null and ${t.decidedAt} is not null)`,
    ),
    check("emergency_requests_amount_only_if_approved", sql`${t.amountApprovedKobo} is null or ${t.status} = 'approved'`),
  ],
);

// ---- Counseling ----------------------------------------------------------------------------

/** Counselors don't sign in; Welfare routes threads to them and relays their guidance. Never deleted. */
export const counselors = pgTable(
  "counselors",
  {
    id: pk(),
    name: text("name").notNull(),
    focus: text("focus").notNull().default(""),
    /** Not taking new threads when false; threads already routed keep them. */
    available: boolean("available").notNull().default(true),
    ...timestamps,
  },
  (t) => [
    check("counselors_name_length", sql`char_length(${t.name}) between 3 and 120`),
    check("counselors_focus_length", sql`char_length(${t.focus}) <= 200`),
  ],
);

export const counselingTopicEnum = pgEnum("counseling_topic", counselingTopics);
export const counselorPreferenceEnum = pgEnum("counselor_preference", counselorPreferences);
export const counselingStatusEnum = pgEnum("counseling_status", ["open", "responded", "closed"]);
export const counselingAuthorEnum = pgEnum("counseling_author", ["member", "welfare"]);

/**
 * A member's conversation with the Welfare Directorate. Deliberately no member_id: memberKey is
 * a keyed hash of it (domain/counseling.ts), so the tables alone never say who asked.
 */
export const counselingThreads = pgTable(
  "counseling_threads",
  {
    id: pk(),
    reference: text("reference").notNull().default(randomCode("CNS-", 10)),
    memberKey: text("member_key").notNull(),
    topic: counselingTopicEnum("topic").notNull(),
    counselorPreference: counselorPreferenceEnum("counselor_preference"),
    status: counselingStatusEnum("status").notNull().default("open"),
    counselorId: uuid("counselor_id").references(() => counselors.id, { onDelete: "restrict" }),
    ...timestamps,
  },
  (t) => [
    unique("counseling_threads_reference_key").on(t.reference),
    index("counseling_threads_member_key_idx").on(t.memberKey, t.updatedAt.desc()),
    index("counseling_threads_status_updated_idx").on(t.status, t.updatedAt),
    index("counseling_threads_counselor_idx").on(t.counselorId),
    check("counseling_threads_reference_upper", sql`${t.reference} = upper(${t.reference})`),
    check("counseling_threads_member_key_format", sql`${t.memberKey} ~ '^[0-9a-f]{64}$'`),
  ],
);

export const counselingMessages = pgTable(
  "counseling_messages",
  {
    id: pk(),
    threadId: uuid("thread_id").notNull().references(() => counselingThreads.id, { onDelete: "cascade" }),
    author: counselingAuthorEnum("author").notNull(),
    body: text("body").notNull(),
    /** The staff member who posted a Welfare reply. Always null on the member's own messages. */
    staffMemberId: uuid("staff_member_id").references(() => members.id, { onDelete: "set null" }),
    createdAt: tstz("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("counseling_messages_thread_created_idx").on(t.threadId, t.createdAt),
    index("counseling_messages_staff_idx").on(t.staffMemberId),
    check("counseling_messages_body_length", sql`char_length(${t.body}) between 1 and 3000`),
    check("counseling_messages_member_has_no_staff", sql`${t.author} = 'welfare' or ${t.staffMemberId} is null`),
  ],
);
