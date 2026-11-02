import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgEnum, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { pk, timestamps, tstz } from "./_shared";
import { members } from "./members";

export const dueStatusEnum = pgEnum("due_status", ["unpaid", "paid", "waived"]);
export const paymentProviderEnum = pgEnum("payment_provider", ["paystack", "flutterwave"]);
export const paymentStatusEnum = pgEnum("payment_status", ["pending", "succeeded", "failed", "abandoned", "refunded"]);
export const paymentKindEnum = pgEnum("payment_kind", ["dues", "sadaqah", "donation"]);

/**
 * The dues set for each session. The current session is the latest one (sessions sort as text).
 * A member's `dues` row is created from it the first time they open the dues page.
 */
export const duesSessions = pgTable(
  "dues_sessions",
  {
    id: pk(),
    /** e.g. "2026/2027" */
    session: text("session").notNull(),
    amountKobo: integer("amount_kobo").notNull(),
    ...timestamps,
  },
  (t) => [
    unique("dues_sessions_session_key").on(t.session),
    check("dues_sessions_session_format", sql`${t.session} ~ '^[0-9]{4}/[0-9]{4}$'`),
    check("dues_sessions_amount_positive", sql`${t.amountKobo} > 0`),
  ],
);

/** What a member owes for a session. Money is integer kobo, never floats. */
export const dues = pgTable(
  "dues",
  {
    id: pk(),
    memberId: uuid("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    /** e.g. "2026/2027" */
    session: text("session").notNull(),
    /** Snapshot of the amount at the time it was raised. */
    amountKobo: integer("amount_kobo").notNull(),
    status: dueStatusEnum("status").notNull().default("unpaid"),
    paidAt: tstz("paid_at"),
    ...timestamps,
  },
  (t) => [
    // member_id leads, so this also serves "this member's dues".
    unique("dues_member_session_key").on(t.memberId, t.session),
    check("dues_session_format", sql`${t.session} ~ '^[0-9]{4}/[0-9]{4}$'`),
    check("dues_amount_positive", sql`${t.amountKobo} > 0`),
    check("dues_paid_has_date", sql`${t.status} <> 'paid' or ${t.paidAt} is not null`),
  ],
);

/**
 * Payment ledger. member_id is SET NULL on member deletion so the financial record
 * survives account erasure; provider_reference still ties it to the provider's records.
 */
export const payments = pgTable(
  "payments",
  {
    id: pk(),
    memberId: uuid("member_id").references(() => members.id, { onDelete: "set null" }),
    duesId: uuid("dues_id").references(() => dues.id, { onDelete: "set null" }),
    kind: paymentKindEnum("kind").notNull(),
    description: text("description").notNull(),
    amountKobo: integer("amount_kobo").notNull(),
    provider: paymentProviderEnum("provider").notNull(),
    /** The reference we send to the provider. Unique so a retried or replayed charge is idempotent. */
    providerReference: text("provider_reference").notNull(),
    status: paymentStatusEnum("status").notNull().default("pending"),
    paidAt: tstz("paid_at"),
    /** Issued when the payment succeeds. Upper-case. */
    receiptReference: text("receipt_reference"),
    ...timestamps,
  },
  (t) => [
    unique("payments_provider_reference_key").on(t.provider, t.providerReference),
    unique("payments_receipt_reference_key").on(t.receiptReference),
    // Payment history page: newest first.
    index("payments_member_created_idx").on(t.memberId, t.createdAt.desc()),
    index("payments_dues_id_idx").on(t.duesId),
    check("payments_amount_positive", sql`${t.amountKobo} > 0`),
    check("payments_description_length", sql`char_length(${t.description}) between 1 and 200`),
    check("payments_reference_length", sql`char_length(${t.providerReference}) between 8 and 100`),
    check("payments_receipt_upper", sql`${t.receiptReference} is null or ${t.receiptReference} = upper(${t.receiptReference})`),
    check("payments_succeeded_complete", sql`${t.status} <> 'succeeded' or (${t.paidAt} is not null and ${t.receiptReference} is not null)`),
  ],
);

/** Every webhook delivery, keyed by the provider's event id, so replays are ignored. */
export const paymentEvents = pgTable(
  "payment_events",
  {
    id: pk(),
    provider: paymentProviderEnum("provider").notNull(),
    eventId: text("event_id").notNull(),
    eventType: text("event_type").notNull(),
    paymentId: uuid("payment_id").references(() => payments.id, { onDelete: "set null" }),
    /** Raw payload, stored only after signature verification. Contains payer details: personal data. */
    payload: jsonb("payload").notNull(),
    processedAt: tstz("processed_at"),
    ...timestamps,
  },
  (t) => [
    unique("payment_events_provider_event_key").on(t.provider, t.eventId),
    index("payment_events_payment_id_idx").on(t.paymentId),
    check("payment_events_payload_size", sql`pg_column_size(${t.payload}) <= 65536`),
  ],
);
