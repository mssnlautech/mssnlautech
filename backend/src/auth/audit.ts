import { createHmac } from "node:crypto";
import type { Database } from "../db";
import { auditLog } from "../db/schema";

/** Anything that can run an insert: the database or a transaction (so an action and its audit row commit together). */
export type Writer = Pick<Database, "insert">;

// Context only. Never put emails, passwords, tokens or free text in here.
type Detail = Record<string, string | number | boolean | null>;

export type AuditEvent = {
  actorMemberId?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  detail?: Detail;
};

/** HMAC-SHA256 of the client IP. The raw address is never stored. */
export const hashIp = (secret: string, ip: string) => createHmac("sha256", secret).update(ip).digest("hex");

export async function writeAudit(db: Writer, secret: string, ip: string | undefined, event: AuditEvent) {
  await db.insert(auditLog).values({
    actorMemberId: event.actorMemberId ?? null,
    action: event.action,
    targetType: event.targetType ?? null,
    targetId: event.targetId ?? null,
    ipHash: ip ? hashIp(secret, ip) : null,
    detail: event.detail ?? null,
  });
}

export const AuditAction = {
  signInSuccess: "auth.sign_in",
  signInFailure: "auth.sign_in_failed",
  passwordChanged: "auth.password_changed",
  passwordReset: "auth.password_reset",
  sessionRevoked: "auth.session_revoked",
  sessionsRevokedAll: "auth.sessions_revoked_all",
  roleGranted: "role.granted",
  roleRevoked: "role.revoked",
  verificationChanged: "member.verification_changed",
  profileUpdated: "member.profile_updated",
  hostelRequestUpdated: "hostel.request_updated",
  emergencyRequestDecided: "emergency.request_decided",
  counselorSaved: "counseling.counselor_saved",
  counselingThreadRouted: "counseling.thread_routed",
  counselingThreadReplied: "counseling.thread_replied",
  counselingThreadStatusChanged: "counseling.thread_status_changed",
  eventSaved: "event.saved",
  eventRegistrationChanged: "event.registration_changed",
  ticketCheckedIn: "ticket.checked_in",
  cbtTestSaved: "cbt.test_saved",
  cbtQuestionsChanged: "cbt.questions_changed",
  duesSessionSaved: "dues.session_saved",
  paymentSucceeded: "payment.succeeded",
  dawrahDayUpdated: "dawrah.day_updated",
  dawrahAttendanceMarked: "dawrah.attendance_marked",
  dawrahImported: "dawrah.imported",
  dawrahCertificatesReleased: "dawrah.certificates_released",
  dawrahExamUpdated: "dawrah.exam_updated",
  dawrahExamQuestionsReplaced: "dawrah.exam_questions_replaced",
  dawrahExamAnswerChanged: "dawrah.exam_answer_changed",
  dawrahExamAttemptReset: "dawrah.exam_attempt_reset",
  libraryMaterialReviewed: "library.material_reviewed",
  libraryMaterialRemoved: "library.material_removed",
  /** Recorded by the admin dashboard, e.g. an export of members' data. detail: { action, target }. */
  dashboardEvent: "dashboard.event",
} as const;
