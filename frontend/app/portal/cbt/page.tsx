import type { Metadata } from "next";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon, Clock01Icon, LockIcon, PlayIcon, TaskDone01Icon } from "@hugeicons/core-free-icons";
import { PortalPageHeader } from "@/components/portal/page-header";
import { Badge } from "@/components/ui/badge";
import type { AttemptSummary, CbtTestSummary } from "@/lib/cbt/types";
import { formatDate, formatEventWhen } from "@/lib/format";
import { requirePortalMember } from "@/lib/auth/session";
import { LOCKED, getCbtAttempts, getCbtTests } from "@/lib/portal/data";

export const metadata: Metadata = { title: "CBT tests" };

const testTitle = (t: { courseCode?: string | null; title: string }) => (t.courseCode ? `${t.courseCode} ${t.title}` : t.title);

export default async function CbtListPage() {
  await requirePortalMember("/portal/cbt");
  const [tests, attempts] = await Promise.all([getCbtTests(), getCbtAttempts()]);

  if (tests === LOCKED || attempts === LOCKED) {
    return (
      <>
        <PortalPageHeader title="CBT tests" description="Tutorial mocks and Madrasah tests. Timed, auto-graded, with explanations for every answer." />
        <p className="flex items-start gap-3 rounded-xl bg-card p-6 text-sm ring-1 ring-foreground/10">
          <HugeiconsIcon icon={LockIcon} size={20} className="mt-0.5 shrink-0 text-primary" />
          Your membership is awaiting confirmation. Tests open for you once an executive confirms your matric number.
        </p>
      </>
    );
  }

  const now = new Date();
  const practice = tests.filter((t) => t.opensAt === null);
  const scheduled = tests.filter((t) => t.opensAt !== null);

  return (
    <>
      <PortalPageHeader title="CBT tests" description="Tutorial mocks and Madrasah tests. Timed, auto-graded, with explanations for every answer." />

      {tests.length === 0 && (
        <p className="rounded-xl border border-dashed bg-card p-6 text-center text-sm text-muted-foreground">
          No tests have been published yet. Check back after tutorials are announced.
        </p>
      )}

      {practice.length > 0 && (
        <Group title="Practice" description="Open any time.">
          {practice.map((t) => (
            <TestCard key={t.id} test={t} now={now} />
          ))}
        </Group>
      )}

      {scheduled.length > 0 && (
        <Group title="Scheduled" description="Each test opens at its scheduled time.">
          {scheduled.map((t) => (
            <TestCard key={t.id} test={t} now={now} />
          ))}
        </Group>
      )}

      <section aria-labelledby="results-heading" className="mt-10">
        <h2 id="results-heading" className="font-heading text-xl font-semibold text-primary">
          Your results
        </h2>
        {attempts.length ? (
          <ul className="mt-4 divide-y divide-border rounded-xl bg-card px-5 shadow-xs ring-1 ring-foreground/10">
            {attempts.map((a) => (
              <AttemptRow key={a.id} attempt={a} />
            ))}
          </ul>
        ) : (
          <p className="mt-3 rounded-xl border border-dashed bg-card p-6 text-center text-sm text-muted-foreground">
            Tests you take will be listed here with your scores.
          </p>
        )}
      </section>
    </>
  );
}

function Group({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="mt-8 first-of-type:mt-0">
      <h2 className="font-heading text-xl font-semibold text-primary">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      <div className="mt-4 grid gap-4 md:grid-cols-2">{children}</div>
    </section>
  );
}

function TestCard({ test, now }: { test: CbtTestSummary; now: Date }) {
  const notYet = test.opensAt !== null && new Date(test.opensAt) > now;
  const closed = test.closesAt !== null && new Date(test.closesAt) <= now;
  return (
    <Link
      href={`/portal/cbt/${test.id}`}
      className="group flex flex-col rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 transition hover:shadow-md hover:ring-primary/30"
    >
      <div className="flex items-center justify-between gap-3">
        <Badge variant="secondary">{test.kind === "madrasah" ? "Madrasah" : "Tutorial"}</Badge>
        {closed ? (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <HugeiconsIcon icon={LockIcon} size={14} />
            Closed
          </span>
        ) : notYet ? (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <HugeiconsIcon icon={LockIcon} size={14} />
            Opens {formatEventWhen(test.opensAt!)}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-brand-green">
            <HugeiconsIcon icon={PlayIcon} size={14} />
            Open now
          </span>
        )}
      </div>
      <h3 className="mt-3 font-heading text-lg font-semibold text-primary group-hover:underline">{testTitle(test)}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{test.description}</p>
      <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
        <span className="inline-flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <HugeiconsIcon icon={TaskDone01Icon} size={16} />
            {test.questionCount} questions
          </span>
          <span className="inline-flex items-center gap-1">
            <HugeiconsIcon icon={Clock01Icon} size={16} />
            {test.durationMinutes} min
          </span>
          {test.singleAttempt && <span>One attempt</span>}
        </span>
        <HugeiconsIcon icon={ArrowRight01Icon} size={18} className="text-primary" />
      </div>
    </Link>
  );
}

function AttemptRow({ attempt: a }: { attempt: AttemptSummary }) {
  const running = a.status === "in_progress";
  const scored = a.correct !== null && a.total !== null && a.total > 0;
  return (
    <li className="flex items-center justify-between gap-4 py-4">
      <div className="min-w-0">
        <p className="truncate font-medium">{testTitle(a)}</p>
        <p className="text-sm text-muted-foreground">{formatDate(a.submittedAt ?? a.startedAt)}</p>
      </div>
      {running ? (
        <Link href={`/portal/cbt/${a.testId}`} className="shrink-0 text-sm font-medium text-primary hover:underline">
          Resume
        </Link>
      ) : scored ? (
        <p className="shrink-0 text-right">
          <span className="font-heading text-lg font-semibold text-primary">{Math.round((a.correct! / a.total!) * 100)}%</span>
          <span className="block text-xs text-muted-foreground">
            {a.correct} of {a.total}
          </span>
        </p>
      ) : (
        <span className="shrink-0 text-sm text-muted-foreground">–</span>
      )}
    </li>
  );
}
