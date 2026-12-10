import type { Metadata } from "next";
import { DawrahExam } from "@/components/site/dawrah-exam";
import { PageHero } from "@/components/site/page-hero";
import { dawrah, dawrahExam, dawrahExamPath, dawrahPath } from "@/lib/content/dawrah";

export const metadata: Metadata = {
  title: `${dawrahExam.heading} · ${dawrah.name}`,
  description: dawrahExam.intro,
  alternates: { canonical: dawrahExamPath },
  robots: { index: false, follow: true },
};

export default function DawrahExamPage() {
  return (
    <>
      <PageHero eyebrow={dawrah.name} title={dawrahExam.heading} description={dawrahExam.intro} back={{ href: dawrahPath, label: "Dawrah attendance" }} />

      <div className="mx-auto max-w-3xl px-4 py-10 sm:py-14">
        <DawrahExam />
      </div>
    </>
  );
}
