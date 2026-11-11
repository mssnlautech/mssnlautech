import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon, ArrowLeft01Icon, CancelCircleIcon, CheckmarkCircle02Icon, RefreshIcon } from "@hugeicons/core-free-icons";
import { HeroBackdrop } from "@/components/site/hero-backdrop";
import { Button } from "@/components/ui/button";
import type { CbtResult, CbtTestSummary } from "@/lib/cbt/types";
import { formatEventWhen } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Topics scored below this share are flagged for revision. */
const WEAK_BELOW = 60;

const reasonNote = {
  manual: null,
  time: "Time ran out, so your test was submitted automatically.",
  tabs: "You left the test too many times, so it was submitted automatically.",
} as const;

function formatDuration(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m ? `${m} min ${s} s` : `${s} s`;
}

export function CbtResults({ test, result, onRetake }: { test: CbtTestSummary; result: CbtResult; onRetake?: () => void }) {
  const topics = result.perSubject.map((s) => ({ ...s, pct: Math.round((s.correct / s.total) * 100) }));
  const weak = topics.filter((t) => t.pct < WEAK_BELOW);

  return (
    <div className="space-y-6">
      <section aria-labelledby="score-heading" className="relative isolate overflow-hidden rounded-xl bg-brand-deep p-6 text-white sm:p-8">
        <HeroBackdrop size="card" />
        <p className="text-sm text-white/70">{test.courseCode ? `${test.courseCode} ${test.title}` : test.title}</p>
        <h1 id="score-heading" className="sr-only">
          Your result
        </h1>
        <p className="mt-2 font-heading text-6xl font-semibold text-brand-neon">{result.percent}%</p>
        <p className="mt-1 text-lg">
          {result.correct} of {result.total} correct
        </p>
        <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <div>
            <dt className="text-white/60">Time taken</dt>
            <dd className="font-medium">{formatDuration(result.elapsedSeconds)}</dd>
          </div>
          <div>
            <dt className="text-white/60">Left the test</dt>
            <dd className="font-medium">
              {result.tabSwitches} {result.tabSwitches === 1 ? "time" : "times"}
            </dd>
          </div>
        </dl>
        {reasonNote[result.reason] && (
          <p className="mt-5 flex items-start gap-2 rounded-lg bg-white/10 p-3 text-sm">
            <HugeiconsIcon icon={Alert02Icon} size={18} className="mt-0.5 shrink-0 text-brand-lime" />
            {reasonNote[result.reason]}
          </p>
        )}
      </section>

      <section aria-labelledby="topics-heading" className="rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 sm:p-6">
        <h2 id="topics-heading" className="font-heading text-lg font-semibold text-primary">
          By topic
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {weak.length ? `Revise ${weak.map((t) => t.subject).join(", ")} before your next attempt.` : "Strong across every topic. Well done!"}
        </p>
        <ul className="mt-5 space-y-4">
          {topics.map((t) => (
            <li key={t.subject} title={`${t.subject}: ${t.correct} of ${t.total} correct (${t.pct}%)`}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-medium">{t.subject}</span>
                <span className="text-muted-foreground">
                  {t.correct}/{t.total} · {t.pct}%
                </span>
              </div>
              <div className="mt-1.5 h-2.5 rounded-full bg-brand-green/15" aria-hidden>
                <div className="h-full rounded-full bg-brand-green" style={{ width: `${Math.max(t.pct, 2)}%` }} />
              </div>
              {t.pct < WEAK_BELOW && (
                <p className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-amber-900">
                  <HugeiconsIcon icon={Alert02Icon} size={14} />
                  Needs revision
                </p>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="review-heading" className="rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 sm:p-6">
        <h2 id="review-heading" className="font-heading text-lg font-semibold text-primary">
          Answers and explanations
        </h2>
        {result.reviewAvailableAt && (
          <p className="mt-3 rounded-lg bg-muted p-4 text-sm text-muted-foreground">
            So nobody can pass them on, answers and explanations appear here once the test closes, {formatEventWhen(result.reviewAvailableAt)}.
          </p>
        )}
        <ol className="mt-5 divide-y divide-border empty:hidden">
          {result.review.map((r, i) => (
            <li key={r.id} className="py-5 first:pt-0 last:pb-0">
              <p
                className={cn(
                  "inline-flex items-center gap-1.5 text-sm font-semibold",
                  r.isCorrect ? "text-brand-green" : "text-destructive",
                )}
              >
                <HugeiconsIcon icon={r.isCorrect ? CheckmarkCircle02Icon : CancelCircleIcon} size={18} />
                Question {i + 1}: {r.isCorrect ? "Correct" : r.yourAnswer ? "Incorrect" : "Not answered"}
              </p>
              <p className="mt-2 font-medium">{r.prompt}</p>
              <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                <div className="rounded-lg bg-muted p-3">
                  <dt className="text-xs text-muted-foreground">Your answer</dt>
                  <dd className="mt-0.5 font-medium">{r.yourAnswer ?? "No answer"}</dd>
                </div>
                <div className="rounded-lg bg-brand-tint p-3">
                  <dt className="text-xs text-muted-foreground">Correct answer</dt>
                  <dd className="mt-0.5 font-medium text-primary">{r.correctAnswer}</dd>
                </div>
              </dl>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{r.explanation}</p>
            </li>
          ))}
        </ol>
      </section>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Link href="/portal/cbt" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
          <HugeiconsIcon icon={ArrowLeft01Icon} size={16} />
          All tests
        </Link>
        {onRetake && (
          <Button size="lg" onClick={onRetake} className="h-11 px-6 text-base">
            <HugeiconsIcon icon={RefreshIcon} data-icon="inline-start" />
            Try again
          </Button>
        )}
      </div>
    </div>
  );
}
