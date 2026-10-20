// Types shared between the CBT server code and the test runner in the browser.
// Nothing here contains answers; those stay in lib/cbt/bank.ts on the server.

export type CbtKind = "tutorial" | "madrasah";

export type CbtTestSummary = {
  id: string;
  kind: CbtKind;
  title: string;
  courseCode?: string;
  description: string;
  /** When the test opens (ISO, WAT). null = practice test, open any time. */
  opensAt: string | null;
  durationMinutes: number;
  /** Questions drawn per attempt (from a larger bank where available). */
  questionCount: number;
  subjects: string[];
};

export type ClientQuestion = {
  id: string;
  subject: string;
  type: "mcq" | "short";
  prompt: string;
  options?: { id: string; text: string }[];
};

export type SubmitReason = "manual" | "time" | "tabs";

export type ReviewItem = {
  id: string;
  subject: string;
  prompt: string;
  yourAnswer: string | null;
  correctAnswer: string;
  isCorrect: boolean;
  explanation: string;
};

export type CbtResult = {
  testId: string;
  correct: number;
  total: number;
  percent: number;
  perSubject: { subject: string; correct: number; total: number }[];
  review: ReviewItem[];
  tabSwitches: number;
  elapsedSeconds: number;
  reason: SubmitReason;
};

/** Leaving the test tab this many times submits the test automatically. */
export const MAX_TAB_SWITCHES = 3;
