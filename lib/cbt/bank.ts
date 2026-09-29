import "server-only";
import type { CbtResult, CbtTestSummary, ClientQuestion, ReviewItem, SubmitReason } from "@/lib/cbt/types";

// SAMPLE question bank (PRD §4.2). The Director of Studies and Madrasah Coordinator will
// upload real banks through the admin area. This module is server-only so answers are
// never bundled into browser code; the browser only ever receives ClientQuestion.

type BankQuestion = ClientQuestion & {
  /** MCQ: the correct option id. Short answer: accepted answers (compared normalised). */
  answer: string | string[];
  explanation: string;
};

type BankTest = CbtTestSummary & { questions: BankQuestion[] };

const mcq = (
  id: string,
  subject: string,
  prompt: string,
  options: string[],
  correctIndex: number,
  explanation: string,
): BankQuestion => ({
  id,
  subject,
  type: "mcq",
  prompt,
  options: options.map((text, i) => ({ id: String.fromCharCode(97 + i), text })),
  answer: String.fromCharCode(97 + correctIndex),
  explanation,
});

const short = (id: string, subject: string, prompt: string, accepted: string[], explanation: string): BankQuestion => ({
  id,
  subject,
  type: "short",
  prompt,
  answer: accepted,
  explanation,
});

const mth101: BankQuestion[] = [
  mcq("m1", "Algebra", "What are the roots of x² − 5x + 6 = 0?", ["2 and 3", "−2 and −3", "1 and 6", "−1 and −6"], 0, "x² − 5x + 6 = (x − 2)(x − 3), so x = 2 or x = 3."),
  mcq("m2", "Algebra", "If 3x + 7 = 22, what is x?", ["3", "5", "7", "15"], 1, "3x = 22 − 7 = 15, so x = 5."),
  mcq("m3", "Sets", "n(A) = 12, n(B) = 9 and n(A ∩ B) = 4. What is n(A ∪ B)?", ["21", "25", "17", "13"], 2, "n(A ∪ B) = n(A) + n(B) − n(A ∩ B) = 12 + 9 − 4 = 17."),
  mcq("m4", "Sets", "How many subsets does a set with 4 elements have?", ["4", "8", "12", "16"], 3, "A set with n elements has 2ⁿ subsets; 2⁴ = 16."),
  mcq("m5", "Trigonometry", "What is sin 30°?", ["1/2", "√3/2", "1", "√2/2"], 0, "sin 30° = 1/2, a standard angle worth memorising."),
  mcq("m6", "Trigonometry", "For any angle θ, sin²θ + cos²θ equals:", ["0", "1", "2", "tan θ"], 1, "This is the Pythagorean identity: sin²θ + cos²θ = 1."),
  short("m7", "Indices & logarithms", "Evaluate 2³ × 2². Give a whole number.", ["32"], "Add the indices: 2³ × 2² = 2⁵ = 32."),
  short("m8", "Indices & logarithms", "Evaluate log₁₀ 1000.", ["3"], "10³ = 1000, so log₁₀ 1000 = 3."),
  mcq("m9", "Sequences & series", "What is the 5th term of the arithmetic sequence 3, 7, 11, …?", ["15", "19", "23", "20"], 1, "a = 3, d = 4, so T₅ = a + 4d = 3 + 16 = 19."),
  short("m10", "Sequences & series", "What is the sum of the first 10 natural numbers?", ["55"], "Sum = n(n + 1)/2 = 10 × 11 / 2 = 55."),
  mcq("m11", "Algebra", "If i is the imaginary unit, what is i²?", ["1", "−1", "i", "0"], 1, "By definition i = √−1, so i² = −1."),
  mcq("m12", "Sequences & series", "What is the coefficient of x² in the expansion of (1 + x)⁴?", ["4", "6", "8", "12"], 1, "The coefficient is ⁴C₂ = 6."),
];

const taharah: BankQuestion[] = [
  mcq("t1", "Terminology", "What is the Arabic term for ritual purification?", ["Zakah", "Taharah", "Sawm", "Hajj"], 1, "Taharah means purification, the condition for the validity of Salah."),
  mcq("t2", "Wudu", "Which of these breaks wudu?", ["Smiling", "Drinking water", "Passing wind", "Reading a book"], 2, "Anything that exits from the private parts, including passing wind, breaks wudu."),
  short("t3", "Wudu", "At most, how many times is each limb washed in wudu according to the Sunnah? Answer with a number.", ["3", "three"], "The Prophet ﷺ washed each limb up to three times; more than three is discouraged."),
  mcq("t4", "Ghusl & Tayammum", "Ghusl becomes obligatory after:", ["Eating a meal", "Janabah (major ritual impurity)", "Reciting the Qur'an", "Walking to the mosque"], 1, "Janabah requires ghusl before Salah can be performed."),
  mcq("t5", "Ghusl & Tayammum", "Tayammum is performed with:", ["Perfume", "Clean earth", "Milk", "Oil"], 1, "Allah says: “then seek clean earth” (Qur'an 5:6). Tayammum is done with clean earth when water cannot be used."),
  mcq("t6", "Water & impurities", "Water whose colour, taste or smell has been changed by an impurity is:", ["Pure and purifying", "Impure, and cannot be used for purification", "Disliked but valid", "Only valid for ghusl"], 1, "Scholars agree that water changed by an impurity becomes impure."),
  mcq("t7", "Terminology", "Istinja refers to:", ["Cleaning oneself after relieving oneself", "Washing the dead", "Rinsing the mouth", "Wiping over socks"], 0, "Istinja is cleaning the private parts after using the toilet, with water or stones."),
  mcq("t8", "Wudu", "Wiping over leather socks instead of washing the feet is known as:", ["Mash 'ala al-khuffayn", "Istinshaq", "Tayammum", "Madmadah"], 0, "Mash 'ala al-khuffayn is a permitted concession established in the Sunnah."),
];

const tests: BankTest[] = [
  {
    id: "mth101-practice",
    kind: "tutorial",
    title: "Practice set",
    courseCode: "MTH101",
    description: "Warm up for the MTH101 mock with a short practice set. Open any time.",
    opensAt: null,
    durationMinutes: 15,
    questionCount: 10,
    subjects: ["Algebra", "Sets", "Trigonometry", "Indices & logarithms", "Sequences & series"],
    questions: mth101,
  },
  {
    id: "taharah-practice",
    kind: "madrasah",
    title: "Taharah basics practice",
    description: "Revise the fundamentals of purification before the Madrasah quiz. Open any time.",
    opensAt: null,
    durationMinutes: 10,
    questionCount: 8,
    subjects: ["Terminology", "Wudu", "Ghusl & Tayammum", "Water & impurities"],
    questions: taharah,
  },
  {
    id: "mth101-mock",
    kind: "tutorial",
    title: "Mock CBT",
    courseCode: "MTH101",
    description: "The timed MTH101 mock examination for 100 level students.",
    opensAt: "2026-10-05T10:00:00+01:00",
    durationMinutes: 60,
    questionCount: 12,
    subjects: ["Algebra", "Sets", "Trigonometry", "Indices & logarithms", "Sequences & series"],
    questions: mth101,
  },
  {
    id: "madrasah-taharah-quiz",
    kind: "madrasah",
    title: "Fiqh of Taharah quiz",
    description: "Madrasah Level 2 quiz on purification.",
    opensAt: "2026-10-10T17:00:00+01:00",
    durationMinutes: 20,
    questionCount: 8,
    subjects: ["Terminology", "Wudu", "Ghusl & Tayammum", "Water & impurities"],
    questions: taharah,
  },
];

const summary = ({ questions, ...rest }: BankTest): CbtTestSummary => {
  void questions;
  return rest;
};

const toClient = ({ answer, explanation, ...q }: BankQuestion): ClientQuestion => {
  void answer;
  void explanation;
  return q;
};

function shuffle<T>(items: T[]) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const normalise = (s: string) => s.toLowerCase().replaceAll(/\s+/g, "");

export function listTests(): CbtTestSummary[] {
  return tests.map(summary);
}

export function getTestSummary(id: string) {
  const t = tests.find((x) => x.id === id);
  return t ? summary(t) : null;
}

export function isOpen(test: CbtTestSummary, now = new Date()) {
  return test.opensAt === null || new Date(test.opensAt) <= now;
}

/** A fresh attempt: questions drawn at random and in random order, options shuffled, no answers. */
export function drawQuestions(testId: string): ClientQuestion[] | null {
  const t = tests.find((x) => x.id === testId);
  if (!t) return null;
  return shuffle(t.questions)
    .slice(0, t.questionCount)
    .map((q) => ({ ...toClient(q), options: q.options && shuffle(q.options) }));
}

export function grade(
  testId: string,
  questionIds: string[],
  answers: Record<string, string>,
  meta: { tabSwitches: number; elapsedSeconds: number; reason: SubmitReason },
): CbtResult | null {
  const t = tests.find((x) => x.id === testId);
  if (!t) return null;
  const asked = [...new Set(questionIds)]
    .map((id) => t.questions.find((q) => q.id === id))
    .filter((q): q is BankQuestion => !!q);
  if (asked.length === 0) return null;

  const review: ReviewItem[] = asked.map((q) => {
    const given = answers[q.id]?.trim() || null;
    let isCorrect: boolean;
    let yourAnswer: string | null;
    let correctAnswer: string;
    if (q.type === "mcq") {
      isCorrect = given === q.answer;
      yourAnswer = q.options?.find((o) => o.id === given)?.text ?? null;
      correctAnswer = q.options?.find((o) => o.id === q.answer)?.text ?? "";
    } else {
      const accepted = q.answer as string[];
      isCorrect = given !== null && accepted.some((a) => normalise(a) === normalise(given));
      yourAnswer = given;
      correctAnswer = accepted[0];
    }
    return { id: q.id, subject: q.subject, prompt: q.prompt, yourAnswer, correctAnswer, isCorrect, explanation: q.explanation };
  });

  const correct = review.filter((r) => r.isCorrect).length;
  const perSubject = t.subjects
    .map((subject) => {
      const items = review.filter((r) => r.subject === subject);
      return { subject, correct: items.filter((r) => r.isCorrect).length, total: items.length };
    })
    .filter((s) => s.total > 0);

  return {
    testId,
    correct,
    total: review.length,
    percent: Math.round((correct / review.length) * 100),
    perSubject,
    review,
    ...meta,
  };
}
