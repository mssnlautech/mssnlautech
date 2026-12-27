// The treasury's dues and payments pages (/organizer/dues): the shapes GET /api/admin/dues and
// GET /api/admin/payments answer (backend/src/routes/payments.ts), and the helpers that total,
// filter and export them. Money arrives in kobo and is shown in naira.

import { TIME_ZONE } from "@/lib/format";

export type DuesSession = { session: string; amountKobo: number };

/** One verified member's dues for a session. */
export type DuesRow = {
  matricNumber: string;
  fullName: string;
  level: string;
  faculty: string;
  department: string;
  status: "paid" | "unpaid";
  amountKobo: number;
  paidAt: string | null;
};

export type DuesLedger = {
  /** Newest first. The first one is the current session. */
  sessions: DuesSession[];
  /** null when no session has been set yet. */
  session: string | null;
  rows: DuesRow[];
};

export const paymentStatuses = [
  { value: "succeeded", label: "Paid" },
  { value: "pending", label: "Pending" },
  { value: "failed", label: "Failed" },
  { value: "abandoned", label: "Abandoned" },
  { value: "refunded", label: "Refunded" },
] as const;
export type PaymentStatus = (typeof paymentStatuses)[number]["value"];

export const paymentKinds = [
  { value: "dues", label: "Dues" },
  { value: "sadaqah", label: "Sadaqah" },
  { value: "donation", label: "Donation" },
] as const;
export type PaymentKind = (typeof paymentKinds)[number]["value"];

export const paymentStatusLabel = (status: string) => paymentStatuses.find((s) => s.value === status)?.label ?? status;
export const paymentKindLabel = (kind: string) => paymentKinds.find((k) => k.value === kind)?.label ?? kind;

export type LedgerPayment = {
  reference: string;
  receiptReference: string | null;
  kind: PaymentKind;
  description: string;
  amountKobo: number;
  status: PaymentStatus;
  paidAt: string | null;
  createdAt: string;
  /** null once the member's account has been deleted: the payment stays on the ledger. */
  member: { fullName: string; matricNumber: string } | null;
};

export type PaymentsPage = {
  payments: LedgerPayment[];
  /** Every payment the filters match, and their sum, not just this page. */
  count: number;
  totalKobo: number;
};

const wholeNaira = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 });
const nairaAndKobo = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", minimumFractionDigits: 2 });

/** "₦2,000", or "₦2,000.50" when there are kobo. */
export const formatNaira = (kobo: number) => (kobo % 100 === 0 ? wholeNaira : nairaAndKobo).format(kobo / 100);

// ---------------------------------------------------------------------------------------------
// Dues by member

export type DuesFilters = { q: string; status: "" | DuesRow["status"]; faculty: string; level: string };
export const noDuesFilters: DuesFilters = { q: "", status: "", faculty: "", level: "" };

/** The rows that match: the search looks at the name and matric number. */
export function filterDues(rows: readonly DuesRow[], filters: DuesFilters) {
  const q = filters.q.trim().toLowerCase();
  return rows.filter(
    (r) =>
      (!filters.status || r.status === filters.status) &&
      (!filters.faculty || r.faculty === filters.faculty) &&
      (!filters.level || r.level === filters.level) &&
      (!q || r.fullName.toLowerCase().includes(q) || r.matricNumber.startsWith(q)),
  );
}

export function duesTotals(rows: readonly DuesRow[]) {
  const totals = { members: rows.length, paid: 0, unpaid: 0, collectedKobo: 0, outstandingKobo: 0 };
  for (const r of rows) {
    if (r.status === "paid") {
      totals.paid += 1;
      totals.collectedKobo += r.amountKobo;
    } else {
      totals.unpaid += 1;
      totals.outstandingKobo += r.amountKobo;
    }
  }
  return totals;
}

/** Each value once, sorted, for a filter's options. */
export const distinct = (values: readonly string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b));

// ---------------------------------------------------------------------------------------------
// Setting a session's dues: the same rules as duesSessionBody in backend/src/routes/payments.ts.

export const DUES_MAX_NAIRA = 1_000_000;

export type DuesSessionErrors = Partial<Record<"session" | "amountNaira", string>>;

export function duesSessionErrors(session: string, amountNaira: string): DuesSessionErrors {
  const errors: DuesSessionErrors = {};
  const years = /^(\d{4})\/(\d{4})$/.exec(session.trim());
  if (!years) errors.session = "Use the form 2026/2027.";
  else if (Number(years[2]) !== Number(years[1]) + 1) errors.session = "The second year must follow the first.";
  const amount = Number(amountNaira.trim());
  if (!/^\d+$/.test(amountNaira.trim()) || amount < 1 || amount > DUES_MAX_NAIRA) {
    errors.amountNaira = `Enter a whole number of naira, from 1 to ${DUES_MAX_NAIRA.toLocaleString("en-NG")}.`;
  }
  return errors;
}

/** The session after the latest one ("2026/2027" gives "2027/2028"), as a hint for the form. */
export function nextSession(latest: string | undefined) {
  const first = latest ? Number(latest.slice(0, 4)) + 1 : NaN;
  return Number.isInteger(first) ? `${first}/${first + 1}` : "2026/2027";
}

// ---------------------------------------------------------------------------------------------
// The payments ledger

export type PaymentFilters = { status: "" | PaymentStatus; kind: "" | PaymentKind; from: string; to: string };

/** The ledger opens on money received. */
export const defaultPaymentFilters: PaymentFilters = { status: "succeeded", kind: "", from: "", to: "" };

/** The most the API gives in one page. */
export const PAYMENTS_PAGE_MAX = 100;

export function paymentsPath(filters: PaymentFilters, offset: number, limit: number): `/api/${string}` {
  const params = new URLSearchParams();
  for (const key of ["status", "kind", "from", "to"] as const) if (filters[key]) params.set(key, filters[key]);
  params.set("limit", String(limit));
  if (offset > 0) params.set("offset", String(offset));
  return `/api/admin/payments?${params.toString()}`;
}

/**
 * Every payment the filters match, a page at a time, for the CSV. Stops when it has `count`
 * payments or a page comes back short, so a payment added meanwhile can't make it loop.
 */
export async function allPayments(
  filters: PaymentFilters,
  fetchPage: (path: `/api/${string}`) => Promise<PaymentsPage | { error: string }>,
): Promise<LedgerPayment[] | { error: string }> {
  const all: LedgerPayment[] = [];
  for (;;) {
    const page = await fetchPage(paymentsPath(filters, all.length, PAYMENTS_PAGE_MAX));
    if ("error" in page) return page;
    all.push(...page.payments);
    if (page.payments.length < PAYMENTS_PAGE_MAX || all.length >= page.count) return all;
  }
}

// ---------------------------------------------------------------------------------------------
// CSV, built in the browser from what the API answered

/** Names are typed by members: stop a spreadsheet reading one as a formula. */
export function csvCell(value: string | number | null) {
  if (value === null) return "";
  let s = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV that opens cleanly in Excel (the BOM) and Google Sheets. */
export const toCsv = (header: readonly string[], rows: readonly (readonly (string | number | null)[])[]) =>
  `﻿${[header, ...rows].map((cells) => cells.map(csvCell).join(",")).join("\r\n")}\r\n`;

/** Naira as a plain number for a spreadsheet: 2000.00. */
const nairaCell = (kobo: number) => (kobo / 100).toFixed(2);

const lagosDateTime = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "2026-12-27 14:05" in Lagos time, which spreadsheets read as a date. */
export function csvDateTime(iso: string | null) {
  if (!iso) return null;
  const parts = Object.fromEntries(lagosDateTime.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

export const duesCsv = (rows: readonly DuesRow[]) =>
  toCsv(
    ["Name", "Matric number", "Level", "Faculty", "Department", "Status", "Amount (NGN)", "Paid on"],
    rows.map((r) => [
      r.fullName,
      r.matricNumber,
      r.level,
      r.faculty,
      r.department,
      r.status === "paid" ? "Paid" : "Unpaid",
      nairaCell(r.amountKobo),
      csvDateTime(r.paidAt),
    ]),
  );

export const paymentsCsv = (payments: readonly LedgerPayment[]) =>
  toCsv(
    ["Started", "Paid on", "Name", "Matric number", "Kind", "Description", "Status", "Amount (NGN)", "Reference", "Receipt"],
    payments.map((p) => [
      csvDateTime(p.createdAt),
      csvDateTime(p.paidAt),
      p.member?.fullName ?? "Deleted account",
      p.member?.matricNumber ?? null,
      paymentKindLabel(p.kind),
      p.description,
      paymentStatusLabel(p.status),
      nairaCell(p.amountKobo),
      p.reference,
      p.receiptReference,
    ]),
  );
