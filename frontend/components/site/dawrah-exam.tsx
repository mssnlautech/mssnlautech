"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  LockKeyIcon,
  Task01Icon,
} from "@hugeicons/core-free-icons";
import { FormNotice, TextField } from "@/components/auth/form-fields";
import { Turnstile, type TurnstileHandle } from "@/components/auth/turnstile";
import { DawrahDataTerms } from "@/components/site/dawrah-data-terms";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiRequest, type ApiFailure } from "@/lib/api/client";
import { failureState, type FormState } from "@/lib/auth/form-state";
import { useFormSubmit } from "@/lib/auth/use-form-submit";
import { dawrah, dawrahExam, dawrahPath } from "@/lib/content/dawrah";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

// The Dawrah exam (CBT): Dawrah attendees start it with their attendance Gmail and the exam code
// from the hall, answer on one page against a per-student timer, and see their score on submit.
// The correct answers appear only once organisers release them. API: docs in backend routes.

type ExamInfo = {
  title: string;
  durationMinutes: number;
  questionCount: number;
  passPercent: number;
  isOpen: boolean;
  answersReleased: boolean;
  requiredForCertificate: boolean;
};

type ExamQuestion = { id: string; prompt: string; options: string[] };

type ExamAttempt = {
  id: string;
  token: string;
  officialName: string;
  startedAt: string;
  deadlineAt: string;
  serverNow: string;
  questions: ExamQuestion[];
  answers: Record<string, number>;
};

export type DawrahExamResult = {
  officialName: string;
  score: number;
  total: number;
  percent: number;
  passed: boolean;
  passPercent: number;
  submittedAt: string;
  answersReleased: boolean;
  review: null | Array<{ id: string; prompt: string; options: string[]; correctIndex: number; chosenIndex: number | null }>;
};

type StartResponse = { status: "in_progress"; attempt: ExamAttempt } | { status: "submitted"; result: DawrahExamResult };

/** An attempt with its deadline on this device's clock, so a phone whose clock is off neither loses nor gains time. */
type RunningAttempt = ExamAttempt & { endsAt: number };

const EMAIL_KEY = "dawrah-exam-email";
const SAVE_DELAY_MS = 1500;
const LETTERS = "ABCDEFGHIJ";

function backupKey(attemptId: string) {
  return `dawrah-exam:${attemptId}`;
}

/** Answers kept on this device, in case the last save didn't reach the server. */
function readBackup(attemptId: string): Record<string, number> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(backupKey(attemptId)) ?? "{}");
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>).filter((entry): entry is [string, number] => Number.isInteger(entry[1])),
    );
  } catch {
    return {};
  }
}

function writeBackup(attemptId: string, answers: Record<string, number>) {
  try {
    window.localStorage.setItem(backupKey(attemptId), JSON.stringify(answers));
  } catch {
    // Private mode or full storage: the server copy still saves.
  }
}

function clearBackup(attemptId: string) {
  try {
    window.localStorage.removeItem(backupKey(attemptId));
  } catch {
    // Nothing to clear.
  }
}

function sameAnswers(a: Record<string, number>, b: Record<string, number>) {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
}

function formatClock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Exam-specific wording for codes whose general message doesn't fit here. */
function examFailure(error: ApiFailure): FormState {
  if (error.code === "dawrah_attendee_not_found") {
    return {
      ...failureState(error),
      message: "We couldn't find Dawrah attendance for that Gmail. Use the same Gmail address you used for Dawrah attendance.",
    };
  }
  return failureState(error);
}

export function DawrahExam() {
  const [info, setInfo] = useState<ExamInfo | null | undefined>(undefined);
  const [loadError, setLoadError] = useState(false);
  const [mode, setMode] = useState<"take" | "result">("take");
  const [attempt, setAttempt] = useState<RunningAttempt | null>(null);
  const [result, setResult] = useState<DawrahExamResult | null>(null);
  const [lostMessage, setLostMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void apiRequest<{ exam: ExamInfo | null }>("/api/dawrah/exam").then((res) => {
      if (!active) return;
      if (res.ok) setInfo(res.data.exam);
      else setLoadError(true);
    });
    return () => {
      active = false;
    };
  }, []);

  if (attempt) {
    return (
      <ExamSession
        key={attempt.token}
        attempt={attempt}
        onFinished={(r) => {
          setAttempt(null);
          setResult(r);
          // Submitted from the bottom of a long page: bring the score into view.
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        onLost={(message) => {
          setAttempt(null);
          setLostMessage(message);
          setMode("take");
        }}
      />
    );
  }

  if (result) {
    return (
      <div className="space-y-6">
        <ExamResultView result={result} />
        <Button type="button" variant="outline" size="lg" onClick={() => setResult(null)} className="h-10 px-4">
          Back
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div role="tablist" aria-label="Dawrah exam actions" className="inline-flex rounded-xl bg-brand-tint p-1">
        {(
          [
            ["take", "Take the exam"],
            ["result", "Check my result"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={mode === value}
            onClick={() => setMode(value)}
            className={cn(
              "rounded-lg px-4 py-2 text-sm font-medium transition",
              mode === value ? "bg-primary text-primary-foreground shadow-xs" : "text-primary hover:bg-white/60",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {loadError && (
        <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          We couldn&apos;t load the exam. Please refresh the page in a moment.
        </p>
      )}

      {mode === "take" ? (
        info === undefined ? (
          !loadError && <div className="rounded-xl bg-card p-6 text-muted-foreground ring-1 ring-foreground/10 sm:p-8">Loading the exam…</div>
        ) : info === null ? (
          <ClosedNotice title="The exam isn't set up yet">
            The Dawah office hasn&apos;t opened the Dawrah exam yet. Come back when it is announced in the hall.
          </ClosedNotice>
        ) : !info.isOpen ? (
          <ClosedNotice title={info.answersReleased ? "The exam has ended" : "The exam isn't open right now"}>
            {info.answersReleased
              ? "Choose “Check my result” to see your score and the correct answers."
              : "The exam opens when it is announced in the hall. Already taken it? Choose “Check my result”."}
            <Button type="button" size="lg" onClick={() => setMode("result")} className="mt-5 h-11 px-6">
              Check my result
            </Button>
          </ClosedNotice>
        ) : (
          <StartForm
            info={info}
            notice={lostMessage}
            onStarted={(a) => {
              setLostMessage(null);
              setAttempt(a);
            }}
            onSubmitted={(r) => {
              setLostMessage(null);
              setResult(r);
            }}
          />
        )
      ) : (
        <ResultLookupForm onResult={setResult} />
      )}

      <DawrahDataTerms />
    </div>
  );
}

function ClosedNotice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-xl bg-brand-tint p-6 sm:p-8">
      <HugeiconsIcon icon={LockKeyIcon} size={22} className="mt-1 shrink-0 text-primary" />
      <div>
        <p className="font-heading text-xl font-semibold text-primary">{title}</p>
        <div className="mt-2 text-muted-foreground">{children}</div>
      </div>
    </div>
  );
}

/** The Gmail used for this exam last time on this device, to save retyping when resuming. */
function rememberedEmail() {
  try {
    return window.sessionStorage.getItem(EMAIL_KEY) ?? "";
  } catch {
    return "";
  }
}

function rememberEmail(email: string) {
  try {
    window.sessionStorage.setItem(EMAIL_KEY, email);
  } catch {
    // Not needed to continue.
  }
}

function StartForm({
  info,
  notice,
  onStarted,
  onSubmitted,
}: {
  info: ExamInfo;
  notice: string | null;
  onStarted: (attempt: RunningAttempt) => void;
  onSubmitted: (result: DawrahExamResult) => void;
}) {
  const turnstile = useRef<TurnstileHandle>(null);
  const { state, pending, run } = useFormSubmit(notice ? { status: "error", message: notice } : undefined);
  // Rendered only after the exam info loads in the browser, so reading storage here is safe.
  const [defaultEmail] = useState(rememberedEmail);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const examCode = String(form.get("examCode") ?? "").trim();

    void run(async () => {
      const token = turnstile.current?.token();
      if (!token) return { status: "error", message: "Please complete the security check, then press Start the exam again." };

      const res = await apiRequest<StartResponse>("/api/dawrah/exam/start", {
        method: "POST",
        body: { email, examCode, turnstileToken: token },
      });
      turnstile.current?.reset();
      if (!res.ok) return examFailure(res.error);
      rememberEmail(email);
      if (res.data.status === "submitted") {
        onSubmitted(res.data.result);
        return;
      }
      const a = res.data.attempt;
      // The server's deadline, counted on this device's clock from the server's "now".
      const endsAt = Date.now() + (Date.parse(a.deadlineAt) - Date.parse(a.serverNow));
      onStarted({ ...a, endsAt });
    });
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl bg-card p-6 shadow-xs ring-1 ring-foreground/10 sm:p-8">
        <h2 className="font-heading text-2xl font-semibold text-primary">{info.title}</h2>
        <dl className="mt-5 grid grid-cols-3 gap-3 text-center">
          {[
            ["Questions", String(info.questionCount)],
            ["Time", `${info.durationMinutes} min`],
            ["Pass mark", info.passPercent > 0 ? `${info.passPercent}%` : "None"],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg bg-muted p-3">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-1 font-heading text-lg font-semibold text-primary">{value}</dd>
            </div>
          ))}
        </dl>
        <h3 className="mt-6 font-semibold">Before you start</h3>
        <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
          {dawrahExam.steps.map((step) => (
            <li key={step} className="flex gap-2">
              <span aria-hidden>•</span>
              <span>{step}</span>
            </li>
          ))}
          <li className="flex gap-2">
            <span aria-hidden>•</span>
            <span>You can take the exam once. If your connection drops, come back and start again with the same Gmail and code to continue.</span>
          </li>
          {info.requiredForCertificate && (
            <li className="flex gap-2">
              <span aria-hidden>•</span>
              <span>
                Your certificate needs {info.passPercent > 0 ? `a pass (${info.passPercent}% or more)` : "you to take the exam"} and at least{" "}
                {dawrah.minDays} of the {dawrah.totalDays} days of attendance.
              </span>
            </li>
          )}
        </ul>
      </section>

      <form onSubmit={onSubmit} className="space-y-6 rounded-xl bg-card p-6 shadow-xs ring-1 ring-foreground/10 sm:p-8">
        <FormNotice state={state} />
        <TextField
          name="email"
          label="Gmail address"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="yourname@gmail.com"
          maxLength={254}
          defaultValue={defaultEmail}
          state={state}
          description="The same Gmail you used for Dawrah attendance."
          required
        />
        <TextField
          name="examCode"
          label="Exam code"
          autoComplete="off"
          autoCapitalize="characters"
          maxLength={32}
          state={state}
          description="Announced in the hall when the exam starts."
          className="font-mono uppercase tracking-wider"
          required
        />
        <Turnstile ref={turnstile} action="dawrah-exam-start" />
        <div className="space-y-3">
          <Button type="submit" size="lg" disabled={pending} className="h-11 px-6 text-base">
            {pending ? "Starting…" : "Start the exam"}
          </Button>
          <p className="text-sm text-muted-foreground">
            The timer starts as soon as the questions appear. By taking the exam you agree to{" "}
            <a href="#dawrah-terms" className="font-medium text-primary underline-offset-4 hover:underline">
              how we use your details
            </a>
            .
          </p>
        </div>
      </form>
    </div>
  );
}

function ExamSession({
  attempt,
  onFinished,
  onLost,
}: {
  attempt: RunningAttempt;
  onFinished: (result: DawrahExamResult) => void;
  onLost: (message: string) => void;
}) {
  const now = useNow();
  // Saved on the server, plus anything newer kept on this device.
  const [answers, setAnswers] = useState<Record<string, number>>(() => ({ ...attempt.answers, ...readBackup(attempt.id) }));
  const [saveFailed, setSaveFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [retries, setRetries] = useState(0);
  const submitting = useRef(false);
  const changed = useRef(false);

  const total = attempt.questions.length;
  const answeredCount = attempt.questions.filter((q) => answers[q.id] !== undefined).length;
  // `now` is null only before the first client render; the full time left is the best guess then.
  const remaining = now ? attempt.endsAt - now.getTime() : Date.parse(attempt.deadlineAt) - Date.parse(attempt.serverNow);
  const timeTone = remaining <= 60_000 ? "critical" : remaining <= 5 * 60_000 ? "warning" : "normal";

  function choose(questionId: string, index: number) {
    if (busy) return;
    changed.current = true;
    setAnswers((current) => {
      const next = { ...current, [questionId]: index };
      writeBackup(attempt.id, next);
      return next;
    });
  }

  async function submit(reason: "manual" | "time") {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setConfirmOpen(false);
    setError(null);
    const res = await apiRequest<{ status: "submitted"; result: DawrahExamResult }>("/api/dawrah/exam/submit", {
      method: "POST",
      body: { attemptId: attempt.id, token: attempt.token, answers },
    });
    submitting.current = false;
    setBusy(false);
    if (res.ok) {
      clearBackup(attempt.id);
      onFinished(res.data.result);
      return;
    }
    if (res.error.code === "invalid_exam_token") {
      onLost(res.error.message);
      return;
    }
    if (reason === "time") {
      setError("Time is up, but we couldn't reach the server to submit. Your answers are saved on this phone. We'll keep trying, or press Submit.");
      setRetries((n) => n + 1);
    } else {
      setError(`${res.error.message} Your answers are kept; press Submit to try again.`);
    }
  }

  const onTimeUp = useEffectEvent(() => void submit("time"));
  const onSaveRejected = useEffectEvent((code: string, message: string) => {
    if (code === "invalid_exam_token") onLost(message);
    // Time ran out on the server, or it was already submitted: submitting returns the result.
    else onTimeUp();
  });

  // Save a moment after the last change, so a refresh or a dropped connection loses nothing.
  // On resume, answers kept on this device that the server doesn't have yet are saved straight away.
  useEffect(() => {
    if (!changed.current && sameAnswers(answers, attempt.answers)) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const res = await apiRequest<{ savedAt: string }>("/api/dawrah/exam/save", {
        method: "POST",
        body: { attemptId: attempt.id, token: attempt.token, answers },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (!res.ok && ["invalid_exam_token", "dawrah_exam_time_up", "dawrah_exam_submitted"].includes(res.error.code)) {
        onSaveRejected(res.error.code, res.error.message);
      } else {
        setSaveFailed(!res.ok);
      }
    }, SAVE_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt, answers]);

  // Submit when the time runs out.
  useEffect(() => {
    const id = setTimeout(() => onTimeUp(), Math.max(0, attempt.endsAt - Date.now()));
    return () => clearTimeout(id);
  }, [attempt]);

  // A failed automatic submit is retried a few times.
  useEffect(() => {
    if (retries === 0 || retries > 12) return;
    const id = setTimeout(() => onTimeUp(), 5000);
    return () => clearTimeout(id);
  }, [retries]);

  // Warn before leaving: the timer keeps running.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onLinkClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest("a[href]");
      if (link && !window.confirm("Leave the exam? Your answers are saved, but the timer keeps running.")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onLinkClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onLinkClick, true);
    };
  }, []);

  const unanswered = total - answeredCount;

  return (
    <div>
      <div className="sticky top-16 z-30 -mx-4 mb-6 flex items-center justify-between gap-3 border-b border-border bg-card/95 px-4 py-3 backdrop-blur">
        <div className="min-w-0">
          <p className="truncate font-heading font-semibold text-primary">{attempt.officialName}</p>
          <p className="text-xs text-muted-foreground">
            {answeredCount} of {total} answered
          </p>
        </div>
        <p
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 font-heading font-semibold tabular-nums",
            timeTone === "critical" && "bg-destructive/10 text-destructive",
            timeTone === "warning" && "bg-amber-100 text-amber-900",
            timeTone === "normal" && "bg-brand-tint text-primary",
          )}
          role="timer"
          aria-label={`Time left ${formatClock(remaining)}`}
        >
          <HugeiconsIcon icon={timeTone === "normal" ? Clock01Icon : Alert02Icon} size={18} />
          {formatClock(remaining)}
        </p>
      </div>

      {error && (
        <p role="alert" className="mb-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {saveFailed && !error && (
        <p role="status" className="mb-4 flex items-start gap-2 rounded-lg bg-amber-100 p-3 text-sm text-amber-900">
          <HugeiconsIcon icon={Alert02Icon} size={18} className="mt-0.5 shrink-0" />
          We couldn&apos;t save your latest answers. Keep going: they&apos;re kept on this phone and sent again with your next change and
          when you submit.
        </p>
      )}

      <ol className="space-y-5">
        {attempt.questions.map((q, i) => (
          <li key={q.id} className="rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 sm:p-6">
            <fieldset disabled={busy}>
              <legend className="flex w-full gap-3 text-base leading-relaxed font-medium sm:text-lg">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-tint text-sm font-semibold text-primary">
                  {i + 1}
                </span>
                <span dir="auto" className="min-w-0 flex-1 whitespace-pre-line">
                  {q.prompt}
                </span>
              </legend>
              <div className="mt-4 space-y-2.5">
                {q.options.map((option, oi) => {
                  const selected = answers[q.id] === oi;
                  return (
                    <label
                      key={oi}
                      className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-input bg-card p-3.5 transition hover:border-primary/40 has-checked:border-primary has-checked:bg-brand-tint has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
                    >
                      <input
                        type="radio"
                        name={`q-${q.id}`}
                        value={oi}
                        checked={selected}
                        onChange={() => choose(q.id, oi)}
                        className="sr-only"
                      />
                      <span
                        aria-hidden
                        className={cn(
                          "grid size-8 shrink-0 place-items-center rounded-full border text-sm font-semibold",
                          selected ? "border-primary bg-primary text-primary-foreground" : "border-input",
                        )}
                      >
                        {LETTERS[oi]}
                      </span>
                      <span dir="auto" className="min-w-0 flex-1 text-base">
                        {option}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </li>
        ))}
      </ol>

      <div className="mt-8 flex flex-col gap-3 rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <p className="text-sm text-muted-foreground">
          {unanswered === 0 ? "All questions answered." : `${unanswered} question${unanswered === 1 ? "" : "s"} not answered yet.`}
        </p>
        <Button type="button" size="lg" onClick={() => setConfirmOpen(true)} disabled={busy} className="h-11 px-6 text-base">
          <HugeiconsIcon icon={Task01Icon} data-icon="inline-start" />
          {busy ? "Submitting…" : "Submit exam"}
        </Button>
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submit your exam?</DialogTitle>
            <DialogDescription>
              You have answered {answeredCount} of {total} questions
              {unanswered > 0 ? `; ${unanswered} ${unanswered === 1 ? "is" : "are"} still unanswered` : ""}. You can&apos;t change your
              answers after submitting.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Keep working
            </Button>
            <Button onClick={() => void submit("manual")} disabled={busy}>
              Submit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function ExamResultView({ result }: { result: DawrahExamResult }) {
  return (
    <div className="space-y-6">
      <section
        role="status"
        className={cn(
          "rounded-xl bg-card p-6 shadow-xs ring-2 sm:p-8",
          result.passed ? "ring-brand-green" : "ring-foreground/15",
        )}
      >
        <p className="text-sm text-muted-foreground">Dawrah exam result for</p>
        <p className="font-heading text-2xl font-semibold text-primary">{result.officialName}</p>
        <div className="mt-6 flex flex-wrap items-end gap-x-6 gap-y-3">
          <p className="font-heading text-5xl font-semibold text-primary tabular-nums">
            {result.score}
            <span className="text-2xl text-muted-foreground">/{result.total}</span>
          </p>
          <p className="pb-1 text-xl font-semibold tabular-nums">{result.percent}%</p>
          <p
            className={cn(
              "mb-1 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold",
              result.passed ? "bg-brand-green/15 text-brand-green" : "bg-destructive/10 text-destructive",
            )}
          >
            <HugeiconsIcon icon={result.passed ? CheckmarkCircle02Icon : Cancel01Icon} size={16} />
            {result.passPercent === 0 ? "Completed" : result.passed ? "Passed" : "Not passed"}
          </p>
        </div>
        <p className="mt-4 text-sm text-muted-foreground">
          {result.passPercent === 0
            ? `Your certificate also needs at least ${dawrah.minDays} of the ${dawrah.totalDays} days of attendance.`
            : result.passed
              ? `You reached the pass mark of ${result.passPercent}%. Your certificate also needs at least ${dawrah.minDays} of the ${dawrah.totalDays} days of attendance.`
              : `The pass mark is ${result.passPercent}%.`}{" "}
          <Link href={dawrahPath} className="font-medium text-primary underline-offset-4 hover:underline">
            Check your attendance and certificate
          </Link>
        </p>
      </section>

      {result.review ? (
        <section aria-labelledby="exam-review-heading" className="space-y-4">
          <h2 id="exam-review-heading" className="font-heading text-xl font-semibold text-primary">
            Correct answers
          </h2>
          <ol className="space-y-4">
            {result.review.map((q, i) => (
              <li key={q.id} className="rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 sm:p-6">
                <p className="flex gap-3 font-medium">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-tint text-sm font-semibold text-primary">
                    {i + 1}
                  </span>
                  <span dir="auto" className="min-w-0 flex-1 whitespace-pre-line">
                    {q.prompt}
                  </span>
                </p>
                <ul className="mt-4 space-y-2">
                  {q.options.map((option, oi) => {
                    const correct = oi === q.correctIndex;
                    const chosen = oi === q.chosenIndex;
                    return (
                      <li
                        key={oi}
                        className={cn(
                          "flex items-center gap-3 rounded-lg border p-3 text-sm",
                          correct && "border-brand-green/40 bg-brand-green/5",
                          chosen && !correct && "border-destructive/40 bg-destructive/5",
                        )}
                      >
                        <span className="w-5 shrink-0 font-semibold text-muted-foreground">{LETTERS[oi]}</span>
                        <span dir="auto" className="min-w-0 flex-1">
                          {option}
                        </span>
                        {(correct || chosen) && (
                          <span
                            className={cn(
                              "inline-flex shrink-0 items-center gap-1 text-xs font-semibold",
                              correct ? "text-brand-green" : "text-destructive",
                            )}
                          >
                            <HugeiconsIcon icon={correct ? CheckmarkCircle02Icon : Cancel01Icon} size={14} />
                            {correct && chosen ? "Your answer" : correct ? "Correct answer" : "Your answer"}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {q.chosenIndex === null && <p className="mt-2 text-xs text-muted-foreground">You didn&apos;t answer this question.</p>}
              </li>
            ))}
          </ol>
        </section>
      ) : (
        <p className="rounded-xl bg-brand-tint p-5 text-sm text-primary">
          Correct answers will be shown here after the exam closes. Come back then and choose &ldquo;Check my result&rdquo; with the same
          Gmail.
        </p>
      )}
    </div>
  );
}

function ResultLookupForm({ onResult }: { onResult: (result: DawrahExamResult) => void }) {
  const turnstile = useRef<TurnstileHandle>(null);
  const { state, pending, run } = useFormSubmit();
  const [defaultEmail] = useState(rememberedEmail);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();

    void run(async () => {
      const token = turnstile.current?.token();
      if (!token) return { status: "error", message: "Please complete the security check, then press Check my result again." };

      const res = await apiRequest<{ result: DawrahExamResult | null; inProgress: boolean }>("/api/dawrah/exam/result", {
        method: "POST",
        body: { email, turnstileToken: token },
      });
      turnstile.current?.reset();
      if (!res.ok) return examFailure(res.error);
      rememberEmail(email);
      if (res.data.result) {
        onResult(res.data.result);
        return;
      }
      return {
        status: "success",
        message: res.data.inProgress
          ? "Your exam is still in progress. Choose “Take the exam” and enter the same Gmail and exam code to continue."
          : "You haven't taken the Dawrah exam yet.",
      };
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6 rounded-xl bg-card p-6 shadow-xs ring-1 ring-foreground/10 sm:p-8">
      <FormNotice state={state} />
      <TextField
        name="email"
        label="Gmail address"
        type="email"
        inputMode="email"
        autoComplete="email"
        placeholder="yourname@gmail.com"
        maxLength={254}
        defaultValue={defaultEmail}
        state={state}
        description="The Gmail you used for Dawrah attendance and the exam."
        required
      />
      <Turnstile ref={turnstile} action="dawrah-exam-result" />
      <Button type="submit" size="lg" disabled={pending} className="h-11 px-6 text-base">
        {pending ? "Checking…" : "Check my result"}
      </Button>
    </form>
  );
}
