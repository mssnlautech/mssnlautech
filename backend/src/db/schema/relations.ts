import { relations } from "drizzle-orm";
import { dues, payments } from "./billing";
import { cbtAnswerKeys, cbtAttemptAnswers, cbtAttempts, cbtQuestions, cbtTests } from "./cbt";
import { events, tickets } from "./events";
import { dawrahAttendance, dawrahAttendees, dawrahCertificates, dawrahDays } from "./dawrah";
import { goldenInkCertificates, goldenInkFiles, goldenInkSubmissions } from "./golden-ink";
import { gpaRecords } from "./gpa";
import { hostelRequests } from "./hostel";
import { members } from "./members";
import { memberRoles, roles } from "./roles";

// Lets a portal page load a member and their data in one query (db.query.members.findFirst
// with `with`) instead of one round trip per table.

export const membersRelations = relations(members, ({ one, many }) => ({
  roles: many(memberRoles, { relationName: "memberRoles" }),
  dues: many(dues),
  payments: many(payments),
  tickets: many(tickets, { relationName: "ticketHolder" }),
  gpa: one(gpaRecords),
  hostelRequests: many(hostelRequests, { relationName: "hostelRequester" }),
  attempts: many(cbtAttempts),
}));

export const rolesRelations = relations(roles, ({ many }) => ({ members: many(memberRoles) }));

export const memberRolesRelations = relations(memberRoles, ({ one }) => ({
  member: one(members, { fields: [memberRoles.memberId], references: [members.id], relationName: "memberRoles" }),
  role: one(roles, { fields: [memberRoles.roleId], references: [roles.id] }),
}));

export const duesRelations = relations(dues, ({ one, many }) => ({
  member: one(members, { fields: [dues.memberId], references: [members.id] }),
  payments: many(payments),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  member: one(members, { fields: [payments.memberId], references: [members.id] }),
  dues: one(dues, { fields: [payments.duesId], references: [dues.id] }),
}));

export const eventsRelations = relations(events, ({ many }) => ({ tickets: many(tickets) }));

export const ticketsRelations = relations(tickets, ({ one }) => ({
  member: one(members, { fields: [tickets.memberId], references: [members.id], relationName: "ticketHolder" }),
  event: one(events, { fields: [tickets.eventSlug], references: [events.slug] }),
}));

export const gpaRecordsRelations = relations(gpaRecords, ({ one }) => ({
  member: one(members, { fields: [gpaRecords.memberId], references: [members.id] }),
}));

export const hostelRequestsRelations = relations(hostelRequests, ({ one }) => ({
  member: one(members, { fields: [hostelRequests.memberId], references: [members.id], relationName: "hostelRequester" }),
}));

export const cbtTestsRelations = relations(cbtTests, ({ many }) => ({
  questions: many(cbtQuestions),
  attempts: many(cbtAttempts),
}));

export const cbtQuestionsRelations = relations(cbtQuestions, ({ one }) => ({
  test: one(cbtTests, { fields: [cbtQuestions.testId], references: [cbtTests.id] }),
  key: one(cbtAnswerKeys),
}));

export const cbtAnswerKeysRelations = relations(cbtAnswerKeys, ({ one }) => ({
  question: one(cbtQuestions, { fields: [cbtAnswerKeys.questionId], references: [cbtQuestions.id] }),
}));

export const cbtAttemptsRelations = relations(cbtAttempts, ({ one, many }) => ({
  member: one(members, { fields: [cbtAttempts.memberId], references: [members.id] }),
  test: one(cbtTests, { fields: [cbtAttempts.testId], references: [cbtTests.id] }),
  answers: many(cbtAttemptAnswers),
}));

export const cbtAttemptAnswersRelations = relations(cbtAttemptAnswers, ({ one }) => ({
  attempt: one(cbtAttempts, { fields: [cbtAttemptAnswers.attemptId], references: [cbtAttempts.id] }),
  question: one(cbtQuestions, { fields: [cbtAttemptAnswers.questionId], references: [cbtQuestions.id] }),
}));

export const goldenInkSubmissionsRelations = relations(goldenInkSubmissions, ({ one, many }) => ({
  files: many(goldenInkFiles),
  certificate: one(goldenInkCertificates),
}));

export const goldenInkFilesRelations = relations(goldenInkFiles, ({ one }) => ({
  submission: one(goldenInkSubmissions, { fields: [goldenInkFiles.submissionId], references: [goldenInkSubmissions.id] }),
}));

export const goldenInkCertificatesRelations = relations(goldenInkCertificates, ({ one }) => ({
  submission: one(goldenInkSubmissions, {
    fields: [goldenInkCertificates.submissionId],
    references: [goldenInkSubmissions.id],
  }),
}));

export const dawrahDaysRelations = relations(dawrahDays, ({ many }) => ({
  attendance: many(dawrahAttendance),
}));

export const dawrahAttendeesRelations = relations(dawrahAttendees, ({ one, many }) => ({
  attendance: many(dawrahAttendance),
  certificate: one(dawrahCertificates),
}));

export const dawrahAttendanceRelations = relations(dawrahAttendance, ({ one }) => ({
  attendee: one(dawrahAttendees, { fields: [dawrahAttendance.attendeeId], references: [dawrahAttendees.id] }),
  day: one(dawrahDays, { fields: [dawrahAttendance.dayNumber], references: [dawrahDays.dayNumber] }),
}));

export const dawrahCertificatesRelations = relations(dawrahCertificates, ({ one }) => ({
  attendee: one(dawrahAttendees, { fields: [dawrahCertificates.attendeeId], references: [dawrahAttendees.id] }),
}));
