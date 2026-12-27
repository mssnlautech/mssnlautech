import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft01Icon, LockIcon } from "@hugeicons/core-free-icons";
import { CbtRunner } from "@/components/cbt/cbt-runner";
import { requirePortalMember } from "@/lib/auth/session";
import { LOCKED, getCbtAttempts, getCbtTest } from "@/lib/portal/data";

export async function generateMetadata({ params }: PageProps<"/portal/cbt/[testId]">): Promise<Metadata> {
  const { testId } = await params;
  const test = await getCbtTest(testId).catch(() => null);
  if (!test || test === LOCKED) return { title: "CBT test" };
  return { title: test.courseCode ? `${test.courseCode} ${test.title}` : test.title };
}

export default async function CbtTestPage({ params }: PageProps<"/portal/cbt/[testId]">) {
  const { testId } = await params;
  await requirePortalMember(`/portal/cbt/${testId}`);
  const [test, attempts] = await Promise.all([getCbtTest(testId), getCbtAttempts()]);
  if (!test) notFound();

  if (test === LOCKED) {
    return (
      <div className="mx-auto max-w-2xl">
        <Link href="/portal/cbt" className="mb-5 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
          <HugeiconsIcon icon={ArrowLeft01Icon} size={16} />
          All tests
        </Link>
        <p className="flex items-start gap-3 rounded-xl bg-card p-6 text-sm ring-1 ring-foreground/10">
          <HugeiconsIcon icon={LockIcon} size={20} className="mt-0.5 shrink-0 text-primary" />
          Your membership is awaiting confirmation. Tests open for you once an executive confirms your matric number.
        </p>
      </div>
    );
  }

  const history = attempts === LOCKED ? [] : attempts.filter((a) => a.testId === test.id);
  return (
    <CbtRunner
      test={test}
      inProgress={history.some((a) => a.status === "in_progress")}
      alreadyTaken={test.singleAttempt && history.some((a) => a.status !== "in_progress")}
    />
  );
}
