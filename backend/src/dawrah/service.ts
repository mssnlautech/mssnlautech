import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "../db";
import { dawrahAttendance, dawrahAttendees, dawrahCertificates, dawrahDays, dawrahSettings } from "../db/schema";
import {
  DAWRAH_DAY_NUMBERS,
  DAWRAH_MIN_DAYS,
  DAWRAH_THRESHOLD_PERCENT,
  DAWRAH_TOTAL_DAYS,
  attendancePercent,
  isCertificateEligible,
  type DawrahAttendanceSource,
} from "../domain/dawrah";
import { isUndefinedTable } from "../lib/db-errors";
import { examGateAllows, getAttendeeExamStatus, loadExamGate } from "./exam-status";

export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type DbRead = Pick<Database, "select">;

export type DawrahCertificateView = {
  verificationCode: string;
  officialName: string;
  attendedDays: number;
  totalDays: number;
  issuedOn: string;
};

export type DawrahAttendeeSummary = {
  id: string;
  officialName: string;
  email: string;
  phoneNumber: string | null;
  attendedDays: number;
  totalDays: number;
  percentage: number;
  thresholdPercent: number;
  minDays: number;
  eligible: boolean;
  days: Record<number, boolean>;
  certificate: DawrahCertificateView | null;
  updatedAt: string;
};

/**
 * Recomputes an attendee's present days and issues/updates/deactivates their certificate.
 * Always runs inside the caller's transaction so attendance and certificate state stay consistent.
 */
export async function syncDawrahCertificate(tx: Tx, attendeeId: string, officialName: string, now: Date): Promise<DawrahCertificateView | null> {
  const rows = await tx
    .select({ dayNumber: dawrahAttendance.dayNumber })
    .from(dawrahAttendance)
    .where(and(eq(dawrahAttendance.attendeeId, attendeeId), eq(dawrahAttendance.present, true)));

  const attendedDays = rows.length;
  const eligible = isCertificateEligible(attendedDays) && examGateAllows(await loadExamGate(tx, [attendeeId]), attendeeId);

  if (eligible) {
    const issuedOn = now.toISOString().slice(0, 10);
    const [cert] = await tx
      .insert(dawrahCertificates)
      .values({
        attendeeId,
        officialName,
        attendedDays,
        totalDays: DAWRAH_TOTAL_DAYS,
        issuedOn,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: dawrahCertificates.attendeeId,
        set: {
          officialName,
          attendedDays,
          totalDays: DAWRAH_TOTAL_DAYS,
          isActive: true,
          updatedAt: now,
        },
      })
      .returning();

    return cert
      ? {
          verificationCode: cert.verificationCode,
          officialName: cert.officialName,
          attendedDays: cert.attendedDays,
          totalDays: cert.totalDays,
          issuedOn: cert.issuedOn,
        }
      : null;
  }

  // Below the minimum days (an admin unmarked one) or the exam not passed: lock it without deleting,
  // so the same code comes back if they qualify again.
  await tx
    .update(dawrahCertificates)
    .set({ isActive: false, updatedAt: now })
    .where(and(eq(dawrahCertificates.attendeeId, attendeeId), eq(dawrahCertificates.isActive, true)));

  return null;
}

/**
 * syncDawrahCertificate for many attendees at once, in three queries whatever the count: used by
 * the CSV import, where one round trip per attendee ran past the request time limit.
 */
export async function syncDawrahCertificates(tx: Tx, attendeeIds: string[], now: Date) {
  if (attendeeIds.length === 0) return;
  const rows = await tx
    .select({ attendeeId: dawrahAttendees.id, officialName: dawrahAttendees.officialName, attendedDays: count(dawrahAttendance.id) })
    .from(dawrahAttendees)
    .leftJoin(dawrahAttendance, and(eq(dawrahAttendance.attendeeId, dawrahAttendees.id), eq(dawrahAttendance.present, true)))
    .where(inArray(dawrahAttendees.id, attendeeIds))
    .groupBy(dawrahAttendees.id, dawrahAttendees.officialName);

  const gate = await loadExamGate(tx, attendeeIds);
  const qualifies = (r: (typeof rows)[number]) => isCertificateEligible(r.attendedDays) && examGateAllows(gate, r.attendeeId);
  const eligible = rows.filter(qualifies);
  const notEligible = rows.filter((r) => !qualifies(r)).map((r) => r.attendeeId);

  if (eligible.length > 0) {
    const issuedOn = now.toISOString().slice(0, 10);
    await tx
      .insert(dawrahCertificates)
      .values(eligible.map((r) => ({ attendeeId: r.attendeeId, officialName: r.officialName, attendedDays: r.attendedDays, totalDays: DAWRAH_TOTAL_DAYS, issuedOn, isActive: true })))
      .onConflictDoUpdate({
        target: dawrahCertificates.attendeeId,
        // Same as the single version: the issue date stays as first issued.
        set: {
          officialName: sql`excluded.official_name`,
          attendedDays: sql`excluded.attended_days`,
          totalDays: DAWRAH_TOTAL_DAYS,
          isActive: true,
          updatedAt: now,
        },
      });
  }
  if (notEligible.length > 0) {
    await tx
      .update(dawrahCertificates)
      .set({ isActive: false, updatedAt: now })
      .where(and(inArray(dawrahCertificates.attendeeId, notEligible), eq(dawrahCertificates.isActive, true)));
  }
}

export async function upsertAttendeeAndMarkDay(
  tx: Tx,
  input: {
    officialName: string;
    email: string;
    phoneNumber: string | null;
    dayNumber: number;
    present: boolean;
    source: DawrahAttendanceSource;
    markedBy?: string | null;
    updateExistingProfile: boolean;
    now: Date;
  },
) {
  const { officialName, email, phoneNumber, dayNumber, present, source, markedBy, updateExistingProfile, now } = input;

  const [existingAttendee] = await tx.select().from(dawrahAttendees).where(eq(dawrahAttendees.email, email)).for("update");

  let attendee = existingAttendee;
  let newAttendee = false;
  if (!attendee) {
    const [inserted] = await tx
      .insert(dawrahAttendees)
      .values({ officialName, email, phoneNumber })
      .returning();
    attendee = inserted!;
    newAttendee = true;
  } else if (updateExistingProfile && (attendee.officialName !== officialName || (phoneNumber !== null && attendee.phoneNumber !== phoneNumber))) {
    const [updated] = await tx
      .update(dawrahAttendees)
      .set({ officialName, phoneNumber: phoneNumber ?? attendee.phoneNumber, updatedAt: now })
      .where(eq(dawrahAttendees.id, attendee.id))
      .returning();
    attendee = updated!;
  }

  const [existingDay] = await tx
    .select({ id: dawrahAttendance.id, present: dawrahAttendance.present })
    .from(dawrahAttendance)
    .where(and(eq(dawrahAttendance.attendeeId, attendee.id), eq(dawrahAttendance.dayNumber, dayNumber)));

  const wasPresent = existingDay?.present ?? false;

  if (!existingDay) {
    await tx.insert(dawrahAttendance).values({
      attendeeId: attendee.id,
      dayNumber,
      present,
      source,
      markedBy: markedBy ?? null,
      checkedInAt: now,
    });
  } else if (existingDay.present !== present || source !== "import") {
    await tx
      .update(dawrahAttendance)
      .set({
        present,
        source,
        markedBy: markedBy ?? null,
        checkedInAt: present ? now : undefined,
        updatedAt: now,
      })
      .where(eq(dawrahAttendance.id, existingDay.id));
  }

  const certificate = await syncDawrahCertificate(tx, attendee.id, attendee.officialName, now);

  const dayRows = await tx
    .select({ dayNumber: dawrahAttendance.dayNumber, present: dawrahAttendance.present })
    .from(dawrahAttendance)
    .where(eq(dawrahAttendance.attendeeId, attendee.id));

  const daysMap: Record<number, boolean> = Object.fromEntries(DAWRAH_DAY_NUMBERS.map((d) => [d, false]));
  for (const r of dayRows) {
    if (r.present) daysMap[r.dayNumber] = true;
  }
  const attendedDays = DAWRAH_DAY_NUMBERS.filter((d) => daysMap[d]).length;

  return {
    attendee,
    newAttendee,
    wasPresent,
    days: daysMap,
    attendedDays,
    certificate,
  };
}

/**
 * When organisers released certificates to attendees, or null while they are still hidden.
 * A missing settings row counts as hidden, and so does a missing table (code deployed before
 * migration 0014 ran): fail closed rather than fail every check-in.
 */
export async function getCertificatesReleasedAt(db: DbRead): Promise<Date | null> {
  try {
    const [row] = await db.select({ at: dawrahSettings.certificatesReleasedAt }).from(dawrahSettings).where(eq(dawrahSettings.id, 1));
    return row?.at ?? null;
  } catch (err) {
    if (isUndefinedTable(err)) return null;
    throw err;
  }
}

export async function getPublicDays(db: DbRead) {
  return db
    .select({
      dayNumber: dawrahDays.dayNumber,
      title: dawrahDays.title,
      isOpen: dawrahDays.isOpen,
    })
    .from(dawrahDays)
    .orderBy(asc(dawrahDays.dayNumber));
}

export async function getAttendeeProgressByEmail(db: DbRead, email: string) {
  const [attendee] = await db.select().from(dawrahAttendees).where(eq(dawrahAttendees.email, email));
  if (!attendee) return null;

  const [dayDefs, attendanceRows, [cert], releasedAt] = await Promise.all([
    getPublicDays(db),
    db
      .select({ dayNumber: dawrahAttendance.dayNumber, present: dawrahAttendance.present })
      .from(dawrahAttendance)
      .where(eq(dawrahAttendance.attendeeId, attendee.id)),
    db
      .select()
      .from(dawrahCertificates)
      .where(and(eq(dawrahCertificates.attendeeId, attendee.id), eq(dawrahCertificates.isActive, true))),
    getCertificatesReleasedAt(db),
  ]);
  const certificatesReleased = releasedAt !== null;
  const exam = await getAttendeeExamStatus(db, attendee.id);

  const presentSet = new Set(attendanceRows.filter((r) => r.present).map((r) => r.dayNumber));
  const attendedDays = DAWRAH_DAY_NUMBERS.filter((d) => presentSet.has(d)).length;
  const attendanceEligible = isCertificateEligible(attendedDays);
  const eligible = attendanceEligible && (!exam?.required || exam.passed === true);

  return {
    officialName: attendee.officialName,
    email: attendee.email,
    attendedDays,
    totalDays: DAWRAH_TOTAL_DAYS,
    percentage: attendancePercent(attendedDays),
    thresholdPercent: DAWRAH_THRESHOLD_PERCENT,
    minDays: DAWRAH_MIN_DAYS,
    attendanceEligible,
    eligible,
    certificatesReleased,
    exam,
    days: dayDefs.map((d) => ({
      dayNumber: d.dayNumber,
      title: d.title,
      present: presentSet.has(d.dayNumber),
    })),
    // Hidden until organisers release certificates, so nobody downloads one before the last day.
    certificate:
      certificatesReleased && eligible && cert
        ? {
            verificationCode: cert.verificationCode,
            officialName: cert.officialName,
            attendedDays: cert.attendedDays,
            totalDays: cert.totalDays,
            issuedOn: cert.issuedOn,
            ...certificateExamScore(exam),
          }
        : null,
  };
}

export async function listDawrahAdminOverview(db: DbRead) {
  const [days, attendees, attendanceRows, certs, releasedAt] = await Promise.all([
    db.select().from(dawrahDays).orderBy(asc(dawrahDays.dayNumber)),
    db.select().from(dawrahAttendees).orderBy(asc(dawrahAttendees.officialName), asc(dawrahAttendees.email)),
    db
      .select({
        attendeeId: dawrahAttendance.attendeeId,
        dayNumber: dawrahAttendance.dayNumber,
        present: dawrahAttendance.present,
      })
      .from(dawrahAttendance)
      .where(eq(dawrahAttendance.present, true)),
    db
      .select()
      .from(dawrahCertificates)
      .where(eq(dawrahCertificates.isActive, true)),
    getCertificatesReleasedAt(db),
  ]);
  const gate = await loadExamGate(db);

  const attendanceByAttendee = new Map<string, Set<number>>();
  const presentCountByDay = new Map<number, number>();
  for (const row of attendanceRows) {
    if (!row.present) continue;
    let set = attendanceByAttendee.get(row.attendeeId);
    if (!set) {
      set = new Set<number>();
      attendanceByAttendee.set(row.attendeeId, set);
    }
    set.add(row.dayNumber);
    presentCountByDay.set(row.dayNumber, (presentCountByDay.get(row.dayNumber) ?? 0) + 1);
  }

  const certByAttendee = new Map(certs.map((c) => [c.attendeeId, c]));

  const summaries: DawrahAttendeeSummary[] = attendees.map((a) => {
    const presentSet = attendanceByAttendee.get(a.id) ?? new Set<number>();
    const dayMap: Record<number, boolean> = Object.fromEntries(DAWRAH_DAY_NUMBERS.map((d) => [d, presentSet.has(d)]));
    const attendedDays = DAWRAH_DAY_NUMBERS.filter((d) => dayMap[d]).length;
    const eligible = isCertificateEligible(attendedDays) && examGateAllows(gate, a.id);
    const cert = certByAttendee.get(a.id);

    return {
      id: a.id,
      officialName: a.officialName,
      email: a.email,
      phoneNumber: a.phoneNumber,
      attendedDays,
      totalDays: DAWRAH_TOTAL_DAYS,
      percentage: attendancePercent(attendedDays),
      thresholdPercent: DAWRAH_THRESHOLD_PERCENT,
      minDays: DAWRAH_MIN_DAYS,
      eligible,
      days: dayMap,
      certificate:
        eligible && cert
          ? {
              verificationCode: cert.verificationCode,
              officialName: cert.officialName,
              attendedDays: cert.attendedDays,
              totalDays: cert.totalDays,
              issuedOn: cert.issuedOn,
            }
          : null,
      updatedAt: a.updatedAt.toISOString(),
    };
  });

  const eligibleCount = summaries.filter((s) => s.eligible).length;
  const certificatesIssued = summaries.filter((s) => s.certificate !== null).length;

  return {
    days: days.map((d) => ({
      dayNumber: d.dayNumber,
      title: d.title,
      isOpen: d.isOpen,
      checkInCode: d.checkInCode,
      presentCount: presentCountByDay.get(d.dayNumber) ?? 0,
    })),
    stats: {
      totalAttendees: summaries.length,
      eligibleCount,
      certificatesIssued,
      totalDays: DAWRAH_TOTAL_DAYS,
      thresholdPercent: DAWRAH_THRESHOLD_PERCENT,
      minDays: DAWRAH_MIN_DAYS,
      certificatesReleased: releasedAt !== null,
      certificatesReleasedAt: releasedAt?.toISOString() ?? null,
    },
    attendees: summaries,
  };
}

/** The exam score printed on a certificate: only for a submitted attempt. */
function certificateExamScore(exam: Awaited<ReturnType<typeof getAttendeeExamStatus>>) {
  return exam?.status === "submitted" && exam.score !== null && exam.total !== null
    ? { examScore: exam.score, examTotal: exam.total }
    : { examScore: null, examTotal: null };
}

export async function getActiveCertificateByCode(db: DbRead, code: string) {
  const [row] = await db
    .select({
      attendeeId: dawrahCertificates.attendeeId,
      verificationCode: dawrahCertificates.verificationCode,
      officialName: dawrahCertificates.officialName,
      attendedDays: dawrahCertificates.attendedDays,
      totalDays: dawrahCertificates.totalDays,
      issuedOn: dawrahCertificates.issuedOn,
    })
    .from(dawrahCertificates)
    .where(and(eq(dawrahCertificates.verificationCode, code), eq(dawrahCertificates.isActive, true)));
  if (!row) return null;
  const { attendeeId, ...cert } = row;
  return { ...cert, ...certificateExamScore(await getAttendeeExamStatus(db, attendeeId)) };
}

/** Ensures all requested day numbers exist; returns matching day rows. */
export async function getDawrahDaysByNumbers(db: DbRead, dayNumbers: number[]) {
  return db.select().from(dawrahDays).where(inArray(dawrahDays.dayNumber, dayNumbers));
}

/** Shows (released) or hides certificates from attendees. Returns when they were released, or null. */
export async function setCertificatesReleased(tx: Tx, released: boolean, now: Date): Promise<Date | null> {
  const releasedAt = released ? now : null;
  const [row] = await tx
    .insert(dawrahSettings)
    .values({ id: 1, certificatesReleasedAt: releasedAt })
    .onConflictDoUpdate({
      target: dawrahSettings.id,
      // Releasing again keeps the first release time.
      set: { certificatesReleasedAt: released ? sql`coalesce(${dawrahSettings.certificatesReleasedAt}, ${now})` : null, updatedAt: now },
    })
    .returning({ at: dawrahSettings.certificatesReleasedAt });
  return row?.at ?? null;
}

/** Re-checks every attendee's certificate, after a change to the exam that can change who qualifies. */
export async function resyncAllDawrahCertificates(tx: Tx, now: Date) {
  const ids = await tx.select({ id: dawrahAttendees.id }).from(dawrahAttendees);
  await syncDawrahCertificates(
    tx,
    ids.map((r) => r.id),
    now,
  );
}
