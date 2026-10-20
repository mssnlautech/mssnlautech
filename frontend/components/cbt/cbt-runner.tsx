"use client";

import Link from "next/link";
import { startTransition, useEffect, useEffectEvent, useState } from "react";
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
import { startAttempt, submitAttempt } from "@/app/portal/cbt/actions";
import { CbtResults } from "@/components/cbt/cbt-results";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { MAX_TAB_SWITCHES, type CbtResult, type CbtTestSummary, type ClientQuestion, type SubmitReason } from "@/lib/cbt/types";
import { formatEventWhen } from "@/lib/format";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

type Attempt = { questions: ClientQuestion[]; startedAt: number; endsAt: number };

function formatClock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function CbtRunner({ test }: { test: CbtTestSummary }) {
  const now = useNow();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [flagged, setFlagged] = useState<Set<string>>(new Set());
  const [index, setIndex] = useState(0);
  const [tabSwitches, setTabSwitches] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState<CbtResult | null>(null);

  const running = attempt !== null && result === null;
  const open = test.opensAt === null || (now !== null && new Date(test.opensAt) <= now);

  function begin() {
    setBusy(true);
    setError(null);
    startTransition(async () => {
      const res = await startAttempt(test.id);
      if (res.ok) {
        const startedAt = Date.now();
        setAttempt({ questions: res.questions, startedAt, endsAt: startedAt + test.durationMinutes * 60_000 });
        setAnswers({});
        setFlagged(new Set());
        setIndex(0);
        setTabSwitches(0);
      } else {
        setError(res.message);
      }
      setBusy(false);
    });
  }

  function submit(reason: SubmitReason, switches = tabSwitches) {
    if (!attempt || busy) return;
    setBusy(true);
    setConfirmOpen(false);
    setError(null);
    const elapsedSeconds = Math.round((Math.min(Date.now(), attempt.endsAt) - attempt.startedAt) / 1000);
    startTransition(async () => {
      const res = await submitAttempt({
        testId: test.id,
        questionIds: attempt.questions.map((q) => q.id),
        answers,
        tabSwitches: switches,
        elapsedSeconds,
        reason,
      });
      if (res.ok) setResult(res.result);
      else setError(res.message);
      setBusy(false);
    });
  }

  function retake() {
    setAttempt(null);
    setResult(null);
  }

  // Latest-value handlers for browser events (see React's useEffectEvent).
  const onTimeUp = useEffectEvent(() => submit("time"));
  const onHidden = useEffectEvent(() => {
    const next = tabSwitches + 1;
    setTabSwitches(next);
    if (next >= MAX_TAB_SWITCHES) submit("tabs", next);
  });

  // Submit automatically when time runs out.
  useEffect(() => {
    if (!running || !attempt) return;
    const id = setTimeout(() => onTimeUp(), Math.max(0, attempt.endsAt - Date.now()));
    return () => clearTimeout(id);
  }, [running, attempt]);

  // Anti-cheat: count every time the member leaves the test tab (PRD §4.2).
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
      if (link && !window.confirm("Leave this test? Your answers will be lost.")) {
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

  if (result) return <CbtResults test={test} result={result} onRetake={test.opensAt === null ? retake : undefined} />;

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
          <li>• Questions and options appear in a random order.</li>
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
          {open ? (
            <Button size="lg" onClick={begin} disabled={busy} className="h-11 px-6 text-base">
              <HugeiconsIcon icon={PlayIcon} data-icon="inline-start" />
              {busy ? "Loading…" : "Start test"}
            </Button>
          ) : (
            <p className="inline-flex items-center gap-2 rounded-lg bg-muted px-4 py-3 text-sm font-medium">
              <HugeiconsIcon icon={LockIcon} size={18} />
              {test.opensAt ? `Opens ${formatEventWhen(test.opensAt)}` : "Checking…"}
            </p>
          )}
        </div>
      </div>
    );
  }

  const question = attempt.questions[index];
  const total = attempt.questions.length;
  const answeredCount = attempt.questions.filter((q) => answers[q.id]?.trim()).length;
  const remaining = now ? attempt.endsAt - now.getTime() : attempt.endsAt - attempt.startedAt;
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
      {/* Test bar: stays in view below the portal header */}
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
