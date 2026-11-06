"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Clock01Icon,
  Flag01Icon,
  LockIcon,
  PlayIcon,
} from "@hugeicons/core-free-icons";
import { CbtResults } from "@/components/cbt/cbt-results";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/api/client";
import {
  MAX_TAB_SWITCHES,
  type CbtResult,
  type CbtTestSummary,
  type ClientQuestion,
  type InProgressAttempt,
  type SubmitReason,
} from "@/lib/cbt/types";
import { formatEventWhen } from "@/lib/format";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

/** `endsAt` is on this device's clock (see begin()). */
type Attempt = { id: string; questions: ClientQuestion[]; endsAt: number };

/** Save answers this long after the last change. */
const SAVE_DELAY_MS = 1500;

function formatClock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * Runs one attempt against the backend: POST .../attempts starts or resumes it (the server draws
 * the questions and fixes the deadline), answers are saved as the member goes, and the server
 * grades what it has stored.
 */
export function CbtRunner({ test, inProgress = false, alreadyTaken = false }: { test: CbtTestSummary; inProgress?: boolean; alreadyTaken?: boolean }) {
  const now = useNow();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [flagged, setFlagged] = useState<Set<string>>(new Set());
  const [index, setIndex] = useState(0);
  const [tabSwitches, setTabSwitches] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState<CbtResult | null>(null);
  const submitting = useRef(false);

  const running = attempt !== null && result === null;
  const notYet = test.opensAt !== null && (now === null || new Date(test.opensAt) > now);
  const closed = test.closesAt !== null && now !== null && new Date(test.closesAt) <= now;

  async function begin() {
    setBusy(true);
    setError(null);
    const path = `/api/cbt/tests/${encodeURIComponent(test.id)}/attempts` as const;
    let res = await apiRequest<InProgressAttempt>(path, { method: "POST" });
    // Two starts raced (another tab): asking again resumes the one that won.
    if (!res.ok && res.error.code === "attempt_in_progress") res = await apiRequest<InProgressAttempt>(path, { method: "POST" });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    const { attempt: a, questions, answers: saved } = res.data;
    // The server's deadline. A new attempt counts its full length from now on this device's clock,
    // so a phone whose clock is off doesn't lose (or gain) time; a resumed one can only go by expiresAt.
    const serverLength = Date.parse(a.expiresAt) - Date.parse(a.startedAt);
    const endsAt = res.status === 201 ? Date.now() + serverLength : Date.parse(a.expiresAt);
    setAttempt({ id: a.id, questions, endsAt });
    setAnswers(saved ?? {});
    setFlagged(new Set());
    setIndex(0);
    setTabSwitches(a.tabSwitches);
    setSaveFailed(false);
  }

  async function submit(reason: SubmitReason, switches = tabSwitches) {
    if (!attempt || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setConfirmOpen(false);
    setError(null);
    const res = await apiRequest<{ result: CbtResult }>(`/api/cbt/attempts/${attempt.id}/submit`, {
      method: "POST",
      body: { answers, tabSwitches: switches, reason },
    });
    submitting.current = false;
    setBusy(false);
    if (res.ok) setResult(res.data.result);
    else setError(`${res.error.message} Your saved answers are kept; press Submit to try again.`);
  }

  function retake() {
    setAttempt(null);
    setResult(null);
  }

  // Latest-value handlers for browser events (see React's useEffectEvent).
  const onTimeUp = useEffectEvent(() => void submit("time"));
  const onHidden = useEffectEvent(() => {
    const next = tabSwitches + 1;
    setTabSwitches(next);
    if (next >= MAX_TAB_SWITCHES) void submit("tabs", next);
  });

  // Save progress a moment after the last change, so a refresh or a dropped connection loses nothing.
  useEffect(() => {
    if (!running || !attempt) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const res = await apiRequest(`/api/cbt/attempts/${attempt.id}/answers`, {
        method: "PUT",
        body: { answers, tabSwitches },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (!res.ok && res.error.code === "attempt_closed") onTimeUp();
      else setSaveFailed(!res.ok);
    }, SAVE_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [running, attempt, answers, tabSwitches]);

  useEffect(() => {
    if (!running || !attempt) return;
    const id = setTimeout(() => onTimeUp(), Math.max(0, attempt.endsAt - Date.now()));
    return () => clearTimeout(id);
  }, [running, attempt]);

  // Anti-cheat: count every time the member leaves the test tab.
  useEffect(() => {
    if (!running) return;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") onHidden();
    };
    // Warn before losing the attempt: closing/reloading the tab (beforeunload) or following
    // an in-app link, which beforeunload doesn't cover. Capture phase runs before next/link.
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onLinkClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest("a[href]");
      if (link && !window.confirm("Leave this test? Your answers are saved, but the timer keeps running.")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onLinkClick, true);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onLinkClick, true);
    };
  }, [running]);

  if (result) return <CbtResults test={test} result={result} onRetake={test.singleAttempt ? undefined : retake} />;

  if (!attempt) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl bg-card p-6 shadow-xs ring-1 ring-foreground/10 sm:p-8">
        <Badge variant="secondary">{test.kind === "madrasah" ? "Madrasah" : "Tutorial"}</Badge>
        <h1 className="mt-3 font-heading text-2xl font-semibold text-primary sm:text-3xl">
          {test.courseCode ? `${test.courseCode} ${test.title}` : test.title}
        </h1>
        <p className="mt-2 text-muted-foreground">{test.description}</p>

        <dl className="mt-6 grid grid-cols-3 gap-3 text-center">
          {[
            ["Questions", String(test.questionCount)],
            ["Time", `${test.durationMinutes} min`],
            ["Topics", String(test.subjects.length)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg bg-muted p-3">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-1 font-heading text-lg font-semibold text-primary">{value}</dd>
            </div>
          ))}
        </dl>

        <h2 className="mt-8 font-semibold">Before you start</h2>
        <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
          <li>• The timer starts when you press Start and cannot be paused. Your test is submitted automatically when time runs out.</li>
          <li>• Your answers are saved as you go. If your connection drops or the page reloads, come back here to carry on.</li>
          <li>• Questions and options appear in a random order.</li>
          {test.singleAttempt && <li>• You can take this test only once.</li>}
          <li>
            • Stay on this page. Leaving the tab or app is recorded, and after {MAX_TAB_SWITCHES} times your test is submitted
            automatically.
          </li>
          <li>• You can flag questions to come back to them before submitting.</li>
        </ul>

        {error && <p role="alert" className="mt-6 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

        <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Link href="/portal/cbt" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            <HugeiconsIcon icon={ArrowLeft01Icon} size={16} />
            All tests
          </Link>
          {inProgress ? (
            <Button size="lg" onClick={() => void begin()} disabled={busy} className="h-11 px-6 text-base">
              <HugeiconsIcon icon={PlayIcon} data-icon="inline-start" />
              {busy ? "Loading…" : "Resume test"}
            </Button>
          ) : alreadyTaken ? (
            <Locked>You&apos;ve taken this test. Your score is under Your results.</Locked>
          ) : closed ? (
            <Locked>This test has closed.</Locked>
          ) : notYet ? (
            <Locked>{test.opensAt && now ? `Opens ${formatEventWhen(test.opensAt)}` : "Checking…"}</Locked>
          ) : (
            <Button size="lg" onClick={() => void begin()} disabled={busy} className="h-11 px-6 text-base">
              <HugeiconsIcon icon={PlayIcon} data-icon="inline-start" />
              {busy ? "Loading…" : "Start test"}
            </Button>
          )}
        </div>
      </div>
    );
  }

  const question = attempt.questions[index];
  const total = attempt.questions.length;
  const answeredCount = attempt.questions.filter((q) => answers[q.id]?.trim()).length;
  // `now` is set from the first client render, long before any attempt exists.
  const remaining = now ? attempt.endsAt - now.getTime() : 0;
  const timeTone = remaining <= 60_000 ? "critical" : remaining <= 5 * 60_000 ? "warning" : "normal";
  const setAnswer = (value: string) => setAnswers((a) => ({ ...a, [question.id]: value }));
  const toggleFlag = () =>
    setFlagged((f) => {
      const next = new Set(f);
      if (next.has(question.id)) next.delete(question.id);
      else next.add(question.id);
      return next;
    });

  return (
    <div>
      <div className="sticky top-16 z-10 -mx-4 mb-4 flex items-center justify-between gap-3 border-b border-border bg-card/95 px-4 py-3 backdrop-blur lg:-mx-8 lg:px-8">
        <div className="min-w-0">
          <p className="truncate font-heading font-semibold text-primary">
            {test.courseCode ? `${test.courseCode} ${test.title}` : test.title}
          </p>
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
          aria-label={`Time left ${formatClock(remaining)}`}
        >
          <HugeiconsIcon icon={timeTone === "normal" ? Clock01Icon : Alert02Icon} size={18} />
          {formatClock(remaining)}
        </p>
      </div>

      {tabSwitches > 0 && (
        <p role="alert" className="mb-4 flex items-start gap-2 rounded-lg bg-amber-100 p-3 text-sm text-amber-900">
          <HugeiconsIcon icon={Alert02Icon} size={18} className="mt-0.5 shrink-0" />
          You left the test {tabSwitches} {tabSwitches === 1 ? "time" : "times"}. After {MAX_TAB_SWITCHES}, your test is submitted
          automatically.
        </p>
      )}
      {error && <p role="alert" className="mb-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      {saveFailed && !error && (
        <p role="status" className="mb-4 flex items-start gap-2 rounded-lg bg-amber-100 p-3 text-sm text-amber-900">
          <HugeiconsIcon icon={Alert02Icon} size={18} className="mt-0.5 shrink-0" />
          We couldn&apos;t save your latest answers. Keep going: they&apos;re sent again with your next change and when you submit.
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
        <section aria-labelledby="question-prompt" className="rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-muted-foreground">
              Question {index + 1} of {total}
            </p>
            <Badge variant="secondary">{question.subject}</Badge>
          </div>
          <h2 id="question-prompt" className="mt-4 text-lg leading-relaxed font-medium sm:text-xl">
            {question.prompt}
          </h2>

          {question.type === "mcq" ? (
            <fieldset className="mt-6 space-y-3">
              <legend className="sr-only">Choose one answer</legend>
              {question.options?.map((o, i) => (
                <label
                  key={o.id}
                  className="flex cursor-pointer items-center gap-3 rounded-lg border border-input bg-card p-3.5 transition hover:border-primary/40 has-checked:border-primary has-checked:bg-brand-tint has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
                >
                  <input
                    type="radio"
                    name={`q-${question.id}`}
                    value={o.id}
                    checked={answers[question.id] === o.id}
                    onChange={() => setAnswer(o.id)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden
                    className={cn(
                      "grid size-8 shrink-0 place-items-center rounded-full border text-sm font-semibold",
                      answers[question.id] === o.id ? "border-primary bg-primary text-primary-foreground" : "border-input",
                    )}
                  >
                    {String.fromCharCode(65 + i)}
                  </span>
                  <span className="text-base">{o.text}</span>
                </label>
              ))}
            </fieldset>
          ) : (
            <div className="mt-6">
              <label htmlFor={`q-${question.id}`} className="text-sm font-medium">
                Your answer
              </label>
              <Input
                id={`q-${question.id}`}
                value={answers[question.id] ?? ""}
                onChange={(e) => setAnswer(e.target.value)}
                autoComplete="off"
                maxLength={200}
                className="mt-2 h-11 bg-card px-3 text-base md:text-base"
              />
            </div>
          )}

          <div className="mt-8 flex items-center justify-between gap-2">
            <Button variant="outline" size="lg" onClick={() => setIndex(index - 1)} disabled={index === 0} className="h-11 px-4">
              <HugeiconsIcon icon={ArrowLeft01Icon} data-icon="inline-start" />
              Previous
            </Button>
            <Button
              variant="ghost"
              size="lg"
              onClick={toggleFlag}
              aria-pressed={flagged.has(question.id)}
              className={cn("h-11 px-3", flagged.has(question.id) && "bg-brand-lime/40 text-brand-deep hover:bg-brand-lime/60")}
            >
              <HugeiconsIcon icon={Flag01Icon} data-icon="inline-start" />
              {flagged.has(question.id) ? "Flagged" : "Flag"}
            </Button>
            {index < total - 1 ? (
              <Button size="lg" onClick={() => setIndex(index + 1)} className="h-11 px-4">
                Next
                <HugeiconsIcon icon={ArrowRight01Icon} data-icon="inline-end" />
              </Button>
            ) : (
              <Button size="lg" onClick={() => setConfirmOpen(true)} disabled={busy} className="h-11 px-4">
                Finish
              </Button>
            )}
          </div>
        </section>

        <aside className="space-y-4">
          <nav aria-label="Questions" className="rounded-xl bg-card p-4 shadow-xs ring-1 ring-foreground/10">
            <p className="text-sm font-medium">Questions</p>
            <ol className="mt-3 grid grid-cols-6 gap-2 lg:grid-cols-5">
              {attempt.questions.map((q, i) => {
                const answered = !!answers[q.id]?.trim();
                return (
                  <li key={q.id}>
                    <button
                      type="button"
                      onClick={() => setIndex(i)}
                      aria-current={i === index ? "step" : undefined}
                      aria-label={`Question ${i + 1}${answered ? ", answered" : ""}${flagged.has(q.id) ? ", flagged" : ""}`}
                      className={cn(
                        "relative grid aspect-square w-full place-items-center rounded-md border text-sm font-medium transition",
                        answered ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:border-primary/40",
                        i === index && "ring-2 ring-brand-green ring-offset-2",
                      )}
                    >
                      {i + 1}
                      {flagged.has(q.id) && <span aria-hidden className="absolute -top-1 -right-1 size-2.5 rounded-full bg-brand-lime ring-2 ring-card" />}
                    </button>
                  </li>
                );
              })}
            </ol>
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-3 rounded-sm bg-primary" /> Answered
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-3 rounded-sm border border-input" /> Not answered
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-brand-lime" /> Flagged
              </span>
            </div>
          </nav>
          <Button size="lg" variant="outline" onClick={() => setConfirmOpen(true)} disabled={busy} className="h-11 w-full text-base">
            {busy ? "Submitting…" : "Submit test"}
          </Button>
        </aside>
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submit your test?</DialogTitle>
            <DialogDescription>
              You have answered {answeredCount} of {total} questions
              {flagged.size > 0 ? ` and flagged ${flagged.size}` : ""}. You can&apos;t change your answers after submitting.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Keep working
            </Button>
            <Button onClick={() => submit("manual")} disabled={busy}>
              Submit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Locked({ children }: { children: React.ReactNode }) {
  return (
    <p className="inline-flex items-center gap-2 rounded-lg bg-muted px-4 py-3 text-sm font-medium">
      <HugeiconsIcon icon={LockIcon} size={18} className="shrink-0" />
      {children}
    </p>
  );
}
