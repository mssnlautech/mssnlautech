// CBT shapes, as the backend's /api/cbt/* routes return them. Nothing here contains answers:
// the bank and the marking live on the backend.

export type CbtKind = "tutorial" | "madrasah";

export type CbtTestSummary = {
  /** The test's slug. */
  id: string;
  kind: CbtKind;
  title: string;
  courseCode?: string;
  description: string;
  /** When the test opens (ISO). null = practice test, open any time. */
  opensAt: string | null;
  /** When it closes (ISO), or null for no closing time. */
  closesAt: string | null;
  durationMinutes: number;
  /** Questions drawn per attempt (from a larger bank where available). */
  questionCount: number;
  /** One attempt per member. */
  singleAttempt: boolean;
  subjects: string[];
};

export type ClientQuestion = {
  id: string;
  subject: string;
  type: "mcq" | "short";
  prompt: string;
  options?: { id: string; text: string }[];
};

/** A running attempt: POST /api/cbt/tests/:id/attempts and GET /api/cbt/attempts/:id. */
export type InProgressAttempt = {
  attempt: { id: string; testId: string; status: "in_progress"; startedAt: string; expiresAt: string; tabSwitches: number };
  questions: ClientQuestion[];
  answers: Record<string, string>;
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
  attemptId: string;
  testId: string;
  correct: number;
  total: number;
  percent: number;
  perSubject: { subject: string; correct: number; total: number }[];
  /** Empty while the review is held back (see reviewAvailableAt). */
  review: ReviewItem[];
  /** Set when answers and explanations are hidden until the test closes. */
  reviewAvailableAt: string | null;
  tabSwitches: number;
  elapsedSeconds: number;
  reason: SubmitReason;
};

/** One row of GET /api/cbt/attempts. */
export type AttemptSummary = {
  id: string;
  testId: string;
  title: string;
  kind: CbtKind;
  courseCode: string | null;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  correct: number | null;
  total: number | null;
};

/** Leaving the test tab this many times submits the test automatically. */
export const MAX_TAB_SWITCHES = 3;
