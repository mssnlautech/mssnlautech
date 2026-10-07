"use server";

import { z } from "zod";
import { drawQuestions, getTestSummary, grade, isOpen } from "@/lib/cbt/bank";
import type { CbtResult, ClientQuestion } from "@/lib/cbt/types";

// TODO(backend): once the database exists, startAttempt should store the attempt
// (member, questions drawn, start time) and submitAttempt should grade that stored
// attempt and enforce the time limit on the server. For now the browser sends back
// the question ids it was given.

type Failure = { ok: false; message: string };

export async function startAttempt(testId: string): Promise<{ ok: true; questions: ClientQuestion[] } | Failure> {
  const test = getTestSummary(testId);
  if (!test) return { ok: false, message: "This test does not exist." };
  if (!isOpen(test)) return { ok: false, message: "This test is not open yet." };
  const questions = drawQuestions(testId);
  return questions ? { ok: true, questions } : { ok: false, message: "Could not load questions." };
}

const submission = z.object({
  testId: z.string(),
  questionIds: z.array(z.string()).min(1).max(200),
  answers: z.record(z.string(), z.string().max(200)),
  tabSwitches: z.number().int().min(0).max(1000),
  elapsedSeconds: z.number().int().min(0),
  reason: z.enum(["manual", "time", "tabs"]),
});

export async function submitAttempt(input: z.input<typeof submission>): Promise<{ ok: true; result: CbtResult } | Failure> {
  const parsed = submission.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Your answers could not be read. Please try again." };
  const { testId, questionIds, answers, ...meta } = parsed.data;
  const result = grade(testId, questionIds, answers, meta);
  return result ? { ok: true, result } : { ok: false, message: "This test could not be graded." };
}
