import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CbtRunner } from "@/components/cbt/cbt-runner";
import { getTestSummary, listTests } from "@/lib/cbt/bank";
import { requireMember } from "@/lib/auth/session";

export function generateStaticParams() {
  return listTests().map((t) => ({ testId: t.id }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: PageProps<"/portal/cbt/[testId]">): Promise<Metadata> {
  const { testId } = await params;
  const test = getTestSummary(testId);
  return test ? { title: test.courseCode ? `${test.courseCode} ${test.title}` : test.title } : {};
}

export default async function CbtTestPage({ params }: PageProps<"/portal/cbt/[testId]">) {
  await requireMember("/portal/cbt");
  const { testId } = await params;
  const test = getTestSummary(testId);
  if (!test) notFound();
  return <CbtRunner test={test} />;
}
