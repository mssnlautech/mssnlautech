// Member portal data (PRD §4). Accounts are not connected yet, so everything here
// returns SAMPLE data for one example member. When auth and the database land, replace
// the bodies of these functions; the portal pages only depend on their signatures.

import { connection } from "next/server";
import { listTests } from "@/lib/cbt/bank";
import { events } from "@/lib/content/events";

export type Member = {
  fullName: string;
  firstName: string;
  email: string;
  matricNumber: string;
  faculty: string;
  department: string;
  level: string;
  gender: "male" | "female";
  residentialArea: string;
};

export type DuesStatus = {
  session: string;
  amount: number; // naira
  status: "paid" | "unpaid";
  paidAt?: string;
};

export type Payment = {
  reference: string;
  description: string;
  amount: number; // naira
  paidAt: string; // YYYY-MM-DD
};

export type UpcomingTest = {
  id: string;
  kind: "tutorial" | "madrasah";
  title: string;
  courseCode?: string;
  startsAt: string; // ISO, WAT
  durationMinutes: number;
  questionCount: number;
};

export type Ticket = {
  code: string;
  eventSlug: string;
  eventTitle: string;
  startsAt: string;
  venue: string;
};

export type GpaSummary = {
  cgpa: number;
  target: number;
  scale: number; // Nigerian 5-point scale
  unitsCompleted: number;
};

export type Dashboard = {
  dues: DuesStatus;
  tests: UpcomingTest[];
  tickets: Ticket[];
  gpa: GpaSummary;
};

/** Whether the portal is showing sample data (true until accounts are live). */
export const IS_PREVIEW = true;

/** The signed-in member. TODO(auth): read the session; redirect to /login when signed out. */
export async function getCurrentMember(): Promise<Member> {
  // Render per request, as the real version will once it reads the session cookie,
  // so dates like "upcoming tests" are never frozen at build time.
  await connection();
  return {
    fullName: "Aisha Bello",
    firstName: "Aisha",
    email: "aisha.bello@lautech.edu.ng",
    matricNumber: "2022000001",
    faculty: "Engineering and Technology",
    department: "Computer Engineering",
    level: "300",
    gender: "female",
    residentialArea: "Under G",
  };
}

/** Dues for the current session and past payments. TODO(payments): read from the ledger. */
export async function getDues(_member: Member): Promise<{ current: DuesStatus; history: Payment[] }> {
  void _member;
  return {
    current: { session: "2026/2027", amount: 2000, status: "unpaid" },
    history: [
      { reference: "RCP-2025-00831", description: "Annual dues 2025/2026", amount: 1500, paidAt: "2025-10-20" },
      { reference: "RCP-2025-01147", description: "Sadaqah: Ramadan feeding", amount: 1000, paidAt: "2026-03-02" },
    ],
  };
}

/** The member's event tickets, soonest first. TODO(backend): read registrations. */
export async function getTickets(_member: Member): Promise<Ticket[]> {
  void _member;
  // Event slug -> ticket code issued at registration.
  const registered: Record<string, string> = {
    "annual-public-lecture-2026": "MSSN-APL26-4K7Q",
    "inter-faculty-football-2026": "MSSN-IFF26-9TXD",
  };
  return events
    .filter((e) => e.slug in registered)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .map((e) => ({
      code: registered[e.slug],
      eventSlug: e.slug,
      eventTitle: e.title,
      startsAt: e.startsAt,
      venue: e.venue,
    }));
}

export async function getTicket(member: Member, code: string) {
  return (await getTickets(member)).find((t) => t.code === code) ?? null;
}

/** CGPA summary. TODO(backend): read from the member's saved GPA planner. */
export async function getGpaSummary(_member: Member): Promise<GpaSummary> {
  void _member;
  return { cgpa: 3.62, target: 4.0, scale: 5, unitsCompleted: 96 };
}

export type HostelRequest = {
  reference: string;
  submittedAt: string; // YYYY-MM-DD
  preferredArea: string;
  roomType: string;
  budgetLabel: string;
  status: "submitted" | "reviewing" | "matched" | "closed";
  /** Filled in by Welfare once the member is matched. */
  match?: { hostelName: string; area: string; contact: string };
};

/** The member's latest hostel request, if any. TODO(backend): read from Welfare's request queue. */
export async function getHostelRequest(_member: Member): Promise<HostelRequest | null> {
  void _member;
  return null;
}

/** Everything the dashboard home shows. */
export async function getDashboard(member: Member): Promise<Dashboard> {
  const [dues, tickets, gpa] = await Promise.all([getDues(member), getTickets(member), getGpaSummary(member)]);
  const now = new Date();
  const tests: UpcomingTest[] = listTests()
    .filter((t) => t.opensAt !== null && new Date(t.opensAt) > now)
    .sort((a, b) => (a.opensAt ?? "").localeCompare(b.opensAt ?? ""))
    .map((t) => ({
      id: t.id,
      kind: t.kind,
      title: t.title,
      courseCode: t.courseCode,
      startsAt: t.opensAt!,
      durationMinutes: t.durationMinutes,
      questionCount: t.questionCount,
    }));
  return { dues: dues.current, tests, tickets: tickets.filter((t) => new Date(t.startsAt) > now), gpa };
}
