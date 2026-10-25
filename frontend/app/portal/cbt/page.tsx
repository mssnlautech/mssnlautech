import type { Metadata } from "next";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon, Clock01Icon, LockIcon, PlayIcon, TaskDone01Icon } from "@hugeicons/core-free-icons";
import { PortalPageHeader } from "@/components/portal/page-header";
import { Badge } from "@/components/ui/badge";
import { listTests } from "@/lib/cbt/bank";
import type { CbtTestSummary } from "@/lib/cbt/types";
import { formatEventWhen } from "@/lib/format";
import { requireMember } from "@/lib/auth/session";

export const metadata: Metadata = { title: "CBT tests" };

export default async function CbtListPage() {
  await requireMember("/portal/cbt");
  const tests = listTests();
  const practice = tests.filter((t) => t.opensAt === null);
  const scheduled = tests
    .filter((t) => t.opensAt !== null)
    .sort((a, b) => (a.opensAt ?? "").localeCompare(b.opensAt ?? ""));

  return (
    <>
      <PortalPageHeader
        title="CBT tests"
        description="Tutorial mocks and Madrasah tests. Timed, auto-graded, with explanations for every answer."
      />

      <Group title="Practice" description="Open any time. Try as often as you like.">
        {practice.map((t) => (
          <TestCard key={t.id} test={t} />
        ))}
      </Group>

      <Group title="Scheduled" description="Each test opens at its scheduled time.">
        {scheduled.map((t) => (
          <TestCard key={t.id} test={t} />
        ))}
      </Group>

      <section aria-labelledby="results-heading" className="mt-10">
        <h2 id="results-heading" className="font-heading text-xl font-semibold text-primary">
          Your results
        </h2>
        <p className="mt-3 rounded-xl border border-dashed bg-card p-6 text-center text-sm text-muted-foreground">
          Your past results will be saved here once member accounts are live.
        </p>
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

function TestCard({ test }: { test: CbtTestSummary }) {
  return (
    <Link
      href={`/portal/cbt/${test.id}`}
      className="group flex flex-col rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 transition hover:shadow-md hover:ring-primary/30"
    >
      <div className="flex items-center justify-between gap-3">
        <Badge variant="secondary">{test.kind === "madrasah" ? "Madrasah" : "Tutorial"}</Badge>
        {test.opensAt === null ? (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-brand-green">
            <HugeiconsIcon icon={PlayIcon} size={14} />
            Open now
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <HugeiconsIcon icon={LockIcon} size={14} />
            Opens {formatEventWhen(test.opensAt)}
          </span>
        )}
      </div>
      <h3 className="mt-3 font-heading text-lg font-semibold text-primary group-hover:underline">
        {test.courseCode ? `${test.courseCode} ${test.title}` : test.title}
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">{test.description}</p>
      <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
        <span className="inline-flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <HugeiconsIcon icon={TaskDone01Icon} size={16} />
            {test.questionCount} questions
          </span>
          <span className="inline-flex items-center gap-1">
            <HugeiconsIcon icon={Clock01Icon} size={16} />
            {test.durationMinutes} min
          </span>
        </span>
        <HugeiconsIcon icon={ArrowRight01Icon} size={18} className="text-primary" />
      </div>
    </Link>
  );
}
