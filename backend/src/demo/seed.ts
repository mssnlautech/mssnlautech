// The demo data: accounts, dues, CBT tests, events and tickets, GPA, library materials and the
// Dawrah, created through the real API (app.inject) and a few direct writes. Used by the local demo
// (scripts/demo.ts, on an in-memory database) and to fill staging's empty database
// (src/seed-staging.ts). Every person in it is invented; never run it against production.

import { eq } from "drizzle-orm";
import type { buildApp } from "../app";
import { sessionCookieName } from "../auth/auth";
import type { Mail } from "../auth/mailer";
import { PROXY_SECRET_HEADER } from "../auth/proxy";
import type { Database } from "../db";
import * as schema from "../db/schema";
import { newPaymentReference, newReceiptReference } from "../payments/settle";

export const DEMO_ACCOUNTS = {
  verified: { email: "demo@example.com", fullName: "Aisha Bello", matricNumber: "2022000101", gender: "female" },
  pending: { email: "pending@example.com", fullName: "Yusuf Ibrahim", matricNumber: "2023000202", gender: "male" },
} as const;

/** The Dawrah participants, looked up by these placeholder Gmail addresses. */
export const DAWRAH_EMAIL = "yourname@gmail.com";
export const DAWRAH_ONE_DAY_EMAIL = "oneday@gmail.com";

export type DemoSeedOptions = {
  app: Awaited<ReturnType<typeof buildApp>>;
  db: Database;
  /** The site's origin, sent as Origin on every request (it must be in TRUSTED_ORIGINS). */
  origin: string;
  /** Password of the two demo accounts that can sign in. */
  password: string;
  /** Where the app's mailer puts emails: the confirmation links are read from here. */
  sent: Mail[];
  /** The backend's proxy secret, when it has one (production mode). */
  proxySecret?: string;
  /** Production mode: the session cookie has its __Host- name. */
  secureCookies: boolean;
  /** Keeps an uploaded file. Without it the library sample is skipped. */
  putFile?: (key: string, body: Buffer, contentType: string) => void;
};

export async function seedDemoData(o: DemoSeedOptions) {
  const { app, db } = o;
  const call = async (method: "GET" | "POST" | "PUT" | "PATCH", url: string, body?: unknown, cookie?: string) => {
    const headers: Record<string, string> = { origin: o.origin, "x-turnstile-token": "demo" };
    if (o.proxySecret) headers[PROXY_SECRET_HEADER] = o.proxySecret;
    if (cookie) headers.cookie = cookie;
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await app.inject({ method, url, headers, payload: body === undefined ? undefined : JSON.stringify(body) });
    if (res.statusCode >= 400) throw new Error(`${method} ${url} answered ${res.statusCode}: ${res.body}`);
    return res;
  };

  // Accounts: register, confirm the email the way the link would, sign in.
  async function account(a: (typeof DEMO_ACCOUNTS)[keyof typeof DEMO_ACCOUNTS]) {
    await call("POST", "/api/auth/register", {
      ...a,
      password: o.password,
      confirmPassword: o.password,
      faculty: "Engineering and Technology",
      department: "Computer Engineering",
      level: "300",
      residentialArea: "Under G",
    });
    await app.background.idle();
    const mail = [...o.sent].reverse().find((m) => m.to === a.email);
    const link = mail && /https?:\/\/\S+/.exec(mail.text);
    if (!link) throw new Error(`no confirmation email for ${a.email}`);
    const url = new URL(link[0]);
    await call("GET", url.pathname + url.search);
    const res = await call("POST", "/api/auth/sign-in/email", { email: a.email, password: o.password });
    const raw = res.headers["set-cookie"];
    const cookie = (Array.isArray(raw) ? raw : [String(raw)]).find((c) => c.startsWith(`${sessionCookieName(o.secureCookies)}=`))?.split(";")[0];
    if (!cookie) throw new Error("no session cookie");
    return cookie;
  }

  const staff = await account(DEMO_ACCOUNTS.verified);
  await account(DEMO_ACCOUNTS.pending);

  // ---- Member verification sample (/organizer/members) ----------------------------------------
  // Three more sign-ups waiting for their matric numbers to be confirmed, so the queue and its
  // search have something to show. They never confirm their email, so they can't sign in.
  for (const m of [
    { email: "zainab@example.com", fullName: "Zainab Akanbi", matricNumber: "2024000707", gender: "female", faculty: "Pure and Applied Sciences", department: "Microbiology", level: "100" },
    { email: "mustapha@example.com", fullName: "Mustapha Oyewole", matricNumber: "2022000808", gender: "male", faculty: "Management Sciences", department: "Marketing", level: "300" },
    { email: "hafsat@example.com", fullName: "Hafsat Ogundele", matricNumber: "2021000909", gender: "female", faculty: "Engineering and Technology", department: "Civil Engineering", level: "400" },
  ])
    await call("POST", "/api/auth/register", { ...m, password: o.password, confirmPassword: o.password, residentialArea: "Stadium" });
  await app.background.idle();
  // ---- end of the member verification sample -------------------------------------------------

  // The verified demo member is confirmed and a super admin, so it can also load the sample data below.
  const [member] = await db.select({ id: schema.members.id }).from(schema.members).where(eq(schema.members.matricNumber, DEMO_ACCOUNTS.verified.matricNumber));
  const [superAdmin] = await db.select({ id: schema.roles.id }).from(schema.roles).where(eq(schema.roles.key, "super_admin"));
  await db.update(schema.members).set({ verificationStatus: "verified" }).where(eq(schema.members.id, member!.id));
  await db.insert(schema.memberRoles).values({ memberId: member!.id, roleId: superAdmin!.id });

  // Dues for this session.
  await call("POST", "/api/admin/dues/sessions", { session: "2026/2027", amountNaira: 2000 }, staff);

  // --- Dues and payments sample data, for the ledger at /organizer/dues -------------------------
  // Last session's dues (most paid), this session's (some paid), a few Sadaqah gifts and payments
  // that didn't go through. There is no Paystack here, so the rows are written directly. The extra
  // members are confirmed but can't sign in: they only fill the ledger.
  await call("POST", "/api/admin/dues/sessions", { session: "2025/2026", amountNaira: 1500 }, staff);
  const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 3600 * 1000);
  const ledgerMembers = [
    { fullName: "Abdulrahman Okunola", matricNumber: "2021000303", gender: "male", faculty: "Pure and Applied Sciences", department: "Biochemistry", level: "400" },
    { fullName: "Fatimah Adeyemi", matricNumber: "2022000404", gender: "female", faculty: "Management Sciences", department: "Accounting", level: "300" },
    { fullName: "Ibrahim Lawal", matricNumber: "2023000505", gender: "male", faculty: "Engineering and Technology", department: "Mechanical Engineering", level: "200" },
    { fullName: "Khadijah Salami", matricNumber: "2025000606", gender: "female", faculty: "Computing and Informatics", department: "Computer Science", level: "100" },
  ] as const;
  // Index 0 is Aisha (demo@example.com), then the members above.
  const payers = [member!.id];
  for (const m of ledgerMembers) {
    const userId = crypto.randomUUID();
    await db.insert(schema.user).values({ id: userId, name: m.fullName, email: `${m.matricNumber}@example.com`, emailVerified: true });
    const [row] = await db
      .insert(schema.members)
      .values({ ...m, userId, residentialArea: "Under G", verificationStatus: "verified" })
      .returning({ id: schema.members.id });
    payers.push(row!.id);
  }
  // [payer, session, days ago it was paid]. Aisha and Ibrahim still owe this session's dues.
  const paidDues = [
    [0, "2025/2026", 330],
    [1, "2025/2026", 340],
    [2, "2025/2026", 300],
    [3, "2025/2026", 250],
    [1, "2026/2027", 40],
    [2, "2026/2027", 12],
    [4, "2026/2027", 3],
  ] as const;
  for (const [who, session, days] of paidDues) {
    const at = daysAgo(days);
    const amountKobo = session === "2025/2026" ? 150_000 : 200_000;
    const [due] = await db
      .insert(schema.dues)
      .values({ memberId: payers[who]!, session, amountKobo, status: "paid", paidAt: at, createdAt: at })
      .returning({ id: schema.dues.id });
    await db.insert(schema.payments).values({
      memberId: payers[who]!,
      duesId: due!.id,
      kind: "dues",
      description: `Annual dues ${session}`,
      amountKobo,
      provider: "paystack",
      providerReference: newPaymentReference(),
      status: "succeeded",
      paidAt: at,
      receiptReference: newReceiptReference(at),
      createdAt: at,
    });
  }
  // [payer, kind, naira, status, days ago]
  const otherPayments = [
    [0, "sadaqah", 5000, "succeeded", 30],
    [3, "dues", 2000, "failed", 20],
    [2, "sadaqah", 1000, "succeeded", 8],
    [4, "sadaqah", 500, "abandoned", 2],
    [1, "sadaqah", 2000, "pending", 0],
  ] as const;
  for (const [who, kind, naira, status, days] of otherPayments) {
    const at = daysAgo(days);
    await db.insert(schema.payments).values({
      memberId: payers[who]!,
      kind,
      description: kind === "dues" ? "Annual dues 2026/2027" : "Sadaqah",
      amountKobo: naira * 100,
      provider: "paystack",
      providerReference: newPaymentReference(),
      status,
      ...(status === "succeeded" ? { paidAt: at, receiptReference: newReceiptReference(at) } : {}),
      createdAt: at,
    });
  }
  // --- End of the dues and payments sample data -------------------------------------------------

  // CBT: one practice test open now, one scheduled for next week.
  const bank = [
    { type: "mcq", subject: "Algebra", prompt: "If 3x + 7 = 22, what is x?", options: ["3", "5", "7", "15"], correct: 1, explanation: "3x = 15, so x = 5." },
    { type: "mcq", subject: "Algebra", prompt: "Solve 2x = 18.", options: ["6", "8", "9", "36"], correct: 2, explanation: "x = 18 / 2 = 9." },
    { type: "mcq", subject: "Sets", prompt: "How many subsets does a 4-element set have?", options: ["4", "8", "16", "24"], correct: 2, explanation: "2^4 = 16." },
    { type: "mcq", subject: "Sets", prompt: "A ∩ ∅ equals…", options: ["A", "∅", "The universal set", "A′"], correct: 1, explanation: "Nothing is in the empty set." },
    { type: "short", subject: "Indices", prompt: "Evaluate 2^3 × 2^2.", accepted: ["32", "thirty two"], explanation: "2^(3+2) = 2^5 = 32." },
    { type: "mcq", subject: "Indices", prompt: "What is 5^0?", options: ["0", "1", "5", "Undefined"], correct: 1, explanation: "Any non-zero number to the power 0 is 1." },
  ];
  const nextWeek = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
  for (const test of [
    { slug: "mth101-practice", title: "Practice set", courseCode: "MTH101", description: "Algebra, sets and indices. Try it as often as you like.", durationMinutes: 10, questionCount: 5 },
    { slug: "mth101-mock", title: "Mock CBT", courseCode: "MTH101", description: "Timed mock for the first-semester exam.", durationMinutes: 15, questionCount: 6, opensAt: nextWeek },
  ]) {
    await call("POST", "/api/admin/cbt/tests", { kind: "tutorial", ...test }, staff);
    await call("POST", `/api/admin/cbt/tests/${test.slug}/questions`, { questions: bank }, staff);
    await call("PATCH", `/api/admin/cbt/tests/${test.slug}`, { isPublished: true }, staff);
  }

  // Ticketing for an event that exists on the site, so its page shows a Register button.
  await call(
    "PUT",
    "/api/admin/events/muslim-innovators-summit-2026",
    { title: "Muslim Innovators Summit (MIS 1.0)", startsAt: "2026-12-12T08:00:00.000Z", venue: "Ogbomoso (exact venue shared with ticket holders)", capacity: 200 },
    staff,
  );

  // ---- Events and tickets for /organizer/events and the door (organizer events tool) ----
  // A lecture next week with registration closed, to open from /organizer/events, and an evening
  // programme today with sample attendees, two already through the door and one cancelled. The
  // attendees have no password: they are only names on tickets.
  const halfHour = 1_800_000;
  const tidy = (fromNowMs: number) => new Date(Math.ceil((Date.now() + fromNowMs) / halfHour) * halfHour).toISOString();
  await call("PUT", "/api/admin/events/freshers-welcome-lecture", { title: "Freshers' Welcome Lecture", startsAt: tidy(7 * 86_400_000), venue: "LAUTECH Central Mosque", capacity: 300 }, staff);
  await call("PATCH", "/api/admin/events/freshers-welcome-lecture/registration", { open: false }, staff);
  await call("PUT", "/api/admin/events/tafsir-evening", { title: "Tafsir Evening", startsAt: tidy(halfHour), venue: "Main Auditorium", capacity: 120 }, staff);
  const attendees = [
    { fullName: "Abdulrahman Oyelami", gender: "male", status: "checked_in" },
    { fullName: "Fatimah Sulaimon", gender: "female", status: "checked_in" },
    { fullName: "Muhammad Adeyemi", gender: "male", status: "valid" },
    { fullName: "Khadijah Lawal", gender: "female", status: "valid" },
    { fullName: "Ibrahim Olanrewaju", gender: "male", status: "valid" },
    { fullName: "Maryam Yusuf", gender: "female", status: "cancelled" },
  ] as const;
  for (const [i, a] of attendees.entries()) {
    const email = `attendee${i + 1}@example.com`;
    const [u] = await db.insert(schema.user).values({ id: `demo-attendee-${i + 1}`, name: a.fullName, email, emailVerified: true }).returning();
    const [m] = await db
      .insert(schema.members)
      .values({
        userId: u!.id,
        fullName: a.fullName,
        matricNumber: `20240003${String(i + 1).padStart(2, "0")}`,
        faculty: "Engineering and Technology",
        department: "Civil Engineering",
        level: "100",
        gender: a.gender,
        residentialArea: "Adenike",
        verificationStatus: "verified",
      })
      .returning();
    const checkedIn = a.status === "checked_in" ? { checkedInAt: new Date(Date.now() - (i + 1) * 300_000), checkedInBy: member!.id } : {};
    await db.insert(schema.tickets).values({ memberId: m!.id, eventSlug: "tafsir-evening", status: a.status, ...checkedIn });
  }
  // ---- end of events and tickets ----

  // Welfare: counselors, an emergency request and a counseling thread for the admin inbox.
  for (const c of [
    { name: "Ustadh Abdulhakeem Bello", focus: "Faith & spirituality, family" },
    { name: "Dr Hafsat Oyelade", focus: "Mental health (licensed psychologist)" },
    { name: "Mallam Ishaq Raji", focus: "Financial worries, family", available: false },
  ]) {
    await call("POST", "/api/admin/counselors", c, staff);
  }
  await call(
    "POST",
    "/api/emergency/requests",
    { type: "medical", details: "Admitted at the health centre for malaria and need help with the drug bill before discharge.", amountNaira: 12000, phone: "0803 123 4567" },
    staff,
  );
  await call(
    "POST",
    "/api/counseling/threads",
    { topic: "academic_stress", counselorPreference: "sister", message: "I failed two courses last semester and I'm scared of telling my parents. I can't concentrate on anything." },
    staff,
  );

  // GPA so the dashboard has numbers.
  await call("PUT", "/api/gpa", { cgpa: 3.62, target: 4, unitsCompleted: 96, planner: null }, staff);

  // The materials library: three approved, one waiting for review.
  const samplePdf = (title: string) =>
    Buffer.from(`%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\n% ${title}\ntrailer<</Root 1 0 R>>\n%%EOF\n`);
  const shared = [
    { title: "Past questions 2019–2024", courseCode: "CPE 301", courseTitle: "Digital Systems Design", type: "past_question", session: "2023/2024", semester: "first", approve: true },
    { title: "Week 1–6 lecture notes", courseCode: "MTH 201", courseTitle: "Mathematical Methods I", type: "notes", description: "Vectors, limits and series, with worked examples.", approve: true },
    { title: "Lecture slides: Operating systems", courseCode: "CSC 303", courseTitle: "Operating Systems I", type: "slides", semester: "second", approve: true },
    { title: "Assignment 2 with solutions", courseCode: "GNS 101", courseTitle: "Use of English", type: "assignment", approve: false },
  ];
  // Needs somewhere to keep the files: skipped where there is none (staging has no file storage).
  const putFile = o.putFile;
  if (putFile) {
    for (const { approve, ...m } of shared) {
      const body = samplePdf(m.title);
      const started = await call("POST", "/api/library/materials", { ...m, file: { name: `${m.title}.pdf`, size: body.byteLength } }, staff);
      const { id, upload } = JSON.parse(started.body) as { id: string; upload: { url: string } };
      putFile(decodeURIComponent(new URL(upload.url).pathname.slice(1)), body, "application/pdf");
      await call("POST", `/api/library/materials/${id}/complete`, {}, staff);
      if (approve) await call("POST", `/api/admin/library/materials/${id}/review`, { decision: "approve" }, staff);
    }
  }

  // ---- Dawrah: one participant who attended all three days, took the exam and has a certificate.
  // For /events/dawrah ("Check status & certificate") and /events/dawrah/exam ("Check my result"),
  // looked up with the placeholder Gmail below. The Dawrah is over: days closed, exam closed,
  // answers and certificates released. As at the real Dawrah, the exam has no pass mark and isn't needed
  // for a certificate. 9 of 10 answers are right, so the review shows both colours.
  const examQuestions = [
    ["How many pillars of Islam are there?", "Three", "Four", "Five", "Six", "C"],
    ["In which month do Muslims fast?", "Sha'ban", "Ramadan", "Shawwal", "Muharram", "B"],
    ["How many obligatory prayers are there each day?", "Three", "Four", "Five", "Six", "C"],
    ["What is the first pillar of Islam?", "The Shahadah", "Salah", "Zakah", "Hajj", "A"],
    ["Which direction do Muslims face in prayer?", "The Ka'bah in Makkah", "Masjid an-Nabawi", "Masjid al-Aqsa", "Due east", "A"],
    ["How many surahs are in the Qur'an?", "110", "112", "114", "120", "C"],
    ["What is the first surah of the Qur'an?", "Al-Baqarah", "Al-Fatihah", "An-Nas", "Al-Ikhlas", "B"],
    ["Which prayer is performed at dawn?", "Fajr", "Dhuhr", "Asr", "Isha", "A"],
    ["In which city was the Prophet Muhammad ﷺ born?", "Makkah", "Madinah", "Ta'if", "Jerusalem", "A"],
    ["What is the Prophet's ﷺ migration from Makkah to Madinah called?", "The Isra'", "The Hijrah", "The Mi'raj", "The Fath", "B"],
  ];
  const csvCell = (v: string) => `"${v.replaceAll('"', '""')}"`;
  const examCsv = ["Question,Option A,Option B,Option C,Option D,Answer", ...examQuestions.map((row) => row.map(csvCell).join(","))].join("\n");
  await call("PATCH", "/api/admin/dawrah/exam", { title: "Dawrah Exam", durationMinutes: 20, examCode: "DAWRAH-DEMO", passPercent: 0, requiredForCertificate: false }, staff);
  await call("PUT", "/api/admin/dawrah/exam/questions", { csvText: examCsv }, staff);
  for (const dayNumber of [1, 2, 3]) {
    await call("POST", "/api/admin/dawrah/attendance", { officialName: "Aisha Bello", email: DAWRAH_EMAIL, phoneNumber: "08012345678", dayNumber, present: true }, staff);
  }
  // A second participant who came on one day only: their certificate shows "Attendance: 1/3 days".
  await call("POST", "/api/admin/dawrah/attendance", { officialName: "Musa Ibrahim", email: DAWRAH_ONE_DAY_EMAIL, phoneNumber: "08087654321", dayNumber: 2, present: true }, staff);
  await call("PATCH", "/api/admin/dawrah/exam", { isOpen: true }, staff);
  const examAdmin = JSON.parse((await call("GET", "/api/admin/dawrah/exam", undefined, staff)).body) as {
    questions: Array<{ id: string; prompt: string; correctIndex: number }>;
  };
  const started = JSON.parse((await call("POST", "/api/dawrah/exam/start", { email: DAWRAH_EMAIL, examCode: "DAWRAH-DEMO", turnstileToken: "demo" })).body) as {
    attempt: { id: string; token: string };
  };
  // Right everywhere except the surahs question (112 instead of 114).
  const examAnswers = Object.fromEntries(
    examAdmin.questions.map((q) => [q.id, q.prompt.startsWith("How many surahs") ? 1 : q.correctIndex]),
  );
  await call("POST", "/api/dawrah/exam/submit", { attemptId: started.attempt.id, token: started.attempt.token, answers: examAnswers });
  await call("PATCH", "/api/admin/dawrah/exam", { isOpen: false, answersReleased: true }, staff);
  await call("PUT", "/api/admin/dawrah/certificates/release", { released: true }, staff);
  // ---- end of the Dawrah sample ----
}
