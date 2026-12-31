import "server-only";
import { cache } from "react";
import { backendGet, type BackendResult } from "@/lib/backend";
import { redirectToLogin, type Member } from "@/lib/auth/session";
import type { AttemptSummary, CbtTestSummary } from "@/lib/cbt/types";
import type { PlannedCourse } from "@/lib/portal/gpa";

// Member portal data, read from the backend as the signed-in member (backend/docs/portal-api.md).
// Money arrives in kobo and leaves here in naira.

export type { Member };

/** What a verified-only route answers for a member whose matric number isn't confirmed yet. */
export const LOCKED = "locked" as const;
export type Locked = typeof LOCKED;

/**
 * The data, or: a redirect to /login when the session has gone (it expired between the layout's
 * check and this call), `LOCKED` for verified-only routes, `null` for 404, and otherwise an error
 * for the portal's error boundary.
 */
async function read<T>(res: BackendResult<T>, opts: { verified?: false; notFound?: false }): Promise<T>;
async function read<T>(res: BackendResult<T>, opts: { verified: true; notFound?: false }): Promise<T | Locked>;
async function read<T>(res: BackendResult<T>, opts: { verified?: false; notFound: true }): Promise<T | null>;
async function read<T>(res: BackendResult<T>, opts: { verified?: boolean; notFound?: boolean }): Promise<T | Locked | null> {
  if (res.ok) return res.data;
  if (res.status === 401) return redirectToLogin();
  if (opts.verified && res.code === "member_not_verified") return LOCKED;
  if (opts.notFound && res.status === 404) return null;
  throw new Error("The member service is unavailable right now.");
}

const naira = (kobo: number) => kobo / 100;

// ---------------------------------------------------------------------------------------------
// Dues and payments

export type DuesStatus = {
  session: string;
  amount: number; // naira
  status: "paid" | "unpaid" | "waived";
  paidAt: string | null;
};

export type Dues = {
  /** null until an admin sets this session's dues. */
  current: DuesStatus | null;
  /** false when the backend has no payment gateway configured. */
  onlinePayment: boolean;
};

export type PaymentStatus = "pending" | "succeeded" | "failed" | "abandoned" | "refunded";

export type Payment = {
  reference: string;
  receiptReference: string | null;
  kind: "dues" | "sadaqah" | "donation";
  description: string;
  amount: number; // naira
  status: PaymentStatus;
  paidAt: string | null;
  createdAt: string;
};

type ApiPayment = Omit<Payment, "amount"> & { amountKobo: number };
const toPayment = ({ amountKobo, ...p }: ApiPayment): Payment => ({ ...p, amount: naira(amountKobo) });

/** This session's dues. Verified members only. */
export async function getDues(): Promise<Dues | Locked> {
  type Body = { current: (Omit<DuesStatus, "amount"> & { amountKobo: number }) | null; onlinePayment: boolean };
  const body = await read(await backendGet<Body>("/api/dues"), { verified: true });
  if (body === LOCKED) return LOCKED;
  const c = body.current;
  return {
    current: c ? { session: c.session, amount: naira(c.amountKobo), status: c.status, paidAt: c.paidAt } : null,
    onlinePayment: body.onlinePayment === true,
  };
}

/** Every payment the member has made, newest first (any status). */
export async function getPayments(): Promise<Payment[]> {
  const body = await read(await backendGet<{ payments: ApiPayment[] }>("/api/payments"), {});
  return body.payments.map(toPayment);
}

// ---------------------------------------------------------------------------------------------
// Event tickets

export type Ticket = {
  code: string;
  status: "valid" | "checked_in";
  checkedInAt: string | null;
  eventSlug: string;
  eventTitle: string;
  startsAt: string;
  venue: string;
};

/** The member's live tickets, soonest event first. */
export async function getTickets(): Promise<Ticket[]> {
  return (await read(await backendGet<{ tickets: Ticket[] }>("/api/tickets"), {})).tickets;
}

export async function getTicket(code: string): Promise<Ticket | null> {
  const body = await read(await backendGet<{ ticket: Ticket }>(`/api/tickets/${encodeURIComponent(code)}`), { notFound: true });
  return body?.ticket ?? null;
}

// ---------------------------------------------------------------------------------------------
// GPA

export type GpaSummary = {
  cgpa: number;
  target: number;
  scale: number; // Nigerian 5-point scale
  unitsCompleted: number;
};

export type GpaRecord = GpaSummary & {
  /** The planner draft, or null before the first save. */
  planner: { courses: PlannedCourse[] } | null;
  /** null until the member first saves. */
  updatedAt: string | null;
};

/** Before the first save: a neutral record. */
const NO_GPA: GpaRecord = { cgpa: 0, target: 4, scale: 5, unitsCompleted: 0, planner: null, updatedAt: null };

export async function getGpa(): Promise<GpaRecord> {
  const body = await read(await backendGet<{ gpa: GpaRecord | null }>("/api/gpa"), {});
  return body.gpa ? { ...NO_GPA, ...body.gpa } : NO_GPA;
}

// ---------------------------------------------------------------------------------------------
// Hostel

export type HostelRequest = {
  reference: string;
  submittedAt: string;
  preferredArea: string;
  roomType: string;
  budgetLabel: string;
  moveIn: string;
  notes: string | null;
  status: "submitted" | "reviewing" | "matched" | "closed";
  /** Filled in by Welfare once the member is matched. */
  match?: { hostelName: string; area: string; contact: string };
};

/** The member's current (latest) hostel request, if any. */
export async function getHostelRequest(): Promise<HostelRequest | null> {
  const body = await read(await backendGet<{ requests: HostelRequest[] }>("/api/hostel/requests"), {});
  return body.requests[0] ?? null;
}

// ---------------------------------------------------------------------------------------------
// Emergency assistance

export type EmergencyRequest = {
  reference: string;
  submittedAt: string;
  type: string;
  details: string;
  amountRequestedNaira: number | null;
  status: "pending" | "approved" | "declined";
  /** Welfare's reply, once decided. */
  decision?: { note: string; amountApprovedNaira: number | null; decidedAt: string };
};

/** The member's emergency requests, newest first. The first is the current one. */
export async function getEmergencyRequests(): Promise<EmergencyRequest[]> {
  return (await read(await backendGet<{ requests: EmergencyRequest[] }>("/api/emergency/requests"), {})).requests;
}

// ---------------------------------------------------------------------------------------------
// Counseling (anonymous to Welfare: see backend/src/domain/counseling.ts)

export type CounselingThread = {
  reference: string;
  topic: string;
  counselorPreference: "brother" | "sister" | null;
  status: "open" | "responded" | "closed";
  openedAt: string;
  updatedAt: string;
  messages: { from: "member" | "welfare"; text: string; at: string }[];
};

/** The member's conversations, most recently active first. */
export async function getCounselingThreads(): Promise<CounselingThread[]> {
  return (await read(await backendGet<{ threads: CounselingThread[] }>("/api/counseling/threads"), {})).threads;
}

export async function getCounselingThread(reference: string): Promise<CounselingThread | null> {
  const res = await backendGet<{ thread: CounselingThread }>(`/api/counseling/threads/${encodeURIComponent(reference)}`);
  // 400: not even a valid reference, so no such thread either.
  if (!res.ok && (res.status === 404 || res.status === 400)) return null;
  return (await read(res, {})).thread;
}

// ---------------------------------------------------------------------------------------------
// CBT (verified members only)

/** Published tests: scheduled ones soonest first, practice tests last. */
export async function getCbtTests(): Promise<CbtTestSummary[] | Locked> {
  const body = await read(await backendGet<{ tests: CbtTestSummary[] }>("/api/cbt/tests"), { verified: true });
  return body === LOCKED ? LOCKED : body.tests;
}

/** One published test. Cached per request, so the page and its metadata share one call. */
export const getCbtTest = cache(async (id: string): Promise<CbtTestSummary | Locked | null> => {
  const res = await backendGet<{ test: CbtTestSummary }>(`/api/cbt/tests/${encodeURIComponent(id)}`);
  if (!res.ok && res.status === 404) return null;
  const body = await read(res, { verified: true });
  return body === LOCKED ? LOCKED : body.test;
});

/** The member's attempts, newest first. */
export async function getCbtAttempts(): Promise<AttemptSummary[] | Locked> {
  const body = await read(await backendGet<{ attempts: AttemptSummary[] }>("/api/cbt/attempts"), { verified: true });
  return body === LOCKED ? LOCKED : body.attempts;
}

// ---------------------------------------------------------------------------------------------
// Dashboard

export type UpcomingTest = Pick<CbtTestSummary, "id" | "kind" | "title" | "courseCode" | "durationMinutes" | "questionCount"> & {
  startsAt: string;
};

export type Dashboard = {
  dues: Dues | Locked;
  tests: UpcomingTest[];
  tickets: Ticket[];
  gpa: GpaRecord;
  hostel: HostelRequest | null;
};

/** Everything the dashboard home shows, in one round of parallel calls. */
export async function getDashboard(): Promise<Dashboard> {
  const [dues, cbt, tickets, gpa, hostel] = await Promise.all([getDues(), getCbtTests(), getTickets(), getGpa(), getHostelRequest()]);
  const now = new Date();
  const tests: UpcomingTest[] =
    cbt === LOCKED
      ? []
      : cbt
          .filter((t) => t.opensAt !== null && new Date(t.opensAt) > now)
          .map((t) => ({
            id: t.id,
            kind: t.kind,
            title: t.title,
            courseCode: t.courseCode,
            startsAt: t.opensAt!,
            durationMinutes: t.durationMinutes,
            questionCount: t.questionCount,
          }));
  return { dues, tests, tickets: tickets.filter((t) => new Date(t.startsAt) > now), gpa, hostel };
}
