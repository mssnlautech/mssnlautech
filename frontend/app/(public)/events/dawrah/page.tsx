import type { Metadata } from "next";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon, Calendar03Icon, Certificate01Icon, CheckmarkCircle02Icon, InformationCircleIcon, Task01Icon } from "@hugeicons/core-free-icons";
import { DawrahAttendanceHub } from "@/components/site/dawrah-attendance-hub";
import { PageHero } from "@/components/site/page-hero";
import { dawrah, dawrahExamPath, dawrahPath, dawrahVerifyPath } from "@/lib/content/dawrah";

export const metadata: Metadata = {
  title: dawrah.name,
  description: `Mark your attendance across the 3 days of ${dawrah.name} and unlock your certificate by attending at least ${dawrah.minDays} of the ${dawrah.totalDays} days and passing the Dawrah exam.`,
  alternates: { canonical: dawrahPath },
};

export default function DawrahPage() {
  return (
    <>
      <PageHero
        eyebrow="3-Day Programme"
        title={dawrah.name}
        description={dawrah.tagline}
        back={{ href: "/events", label: "All events" }}
      >
        <div className="mt-6 flex flex-wrap gap-3">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-sm font-medium">
            <HugeiconsIcon icon={Calendar03Icon} size={16} className="text-brand-lime" />
            {dawrah.totalDays} days
          </p>
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-sm font-medium">
            <HugeiconsIcon icon={Certificate01Icon} size={16} className="text-brand-lime" />
            {dawrah.minDays} of {dawrah.totalDays} days + exam unlocks certificate
          </p>
        </div>
      </PageHero>

      <div className="mx-auto grid max-w-6xl gap-12 px-4 py-14 lg:grid-cols-[1fr_340px]">
        <div>
          <DawrahAttendanceHub />
        </div>

        <aside className="space-y-6 print:hidden">
          <Link
            href={dawrahExamPath}
            className="flex items-center gap-3 rounded-xl bg-primary p-5 text-primary-foreground transition hover:bg-primary/90"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white/10 text-brand-lime">
              <HugeiconsIcon icon={Task01Icon} size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-heading font-semibold">Dawrah exam (CBT)</span>
              <span className="block text-sm text-primary-foreground/80">Take the exam with the Gmail you used for attendance</span>
            </span>
            <HugeiconsIcon icon={ArrowRight01Icon} size={18} className="shrink-0" />
          </Link>

          <section className="rounded-xl bg-brand-tint p-6">
            <h2 className="flex items-center gap-2 font-heading text-lg font-semibold text-primary">
              <HugeiconsIcon icon={InformationCircleIcon} size={20} />
              Day 1 attendance transfer
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{dawrah.dayOneTransferNote}</p>
          </section>

          <section className="rounded-xl bg-card p-6 ring-1 ring-foreground/10">
            <h2 className="font-heading text-lg font-semibold text-primary">How certificates unlock</h2>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              {dawrah.rules.map((rule) => (
                <li key={rule} className="flex gap-2.5">
                  <HugeiconsIcon icon={CheckmarkCircle02Icon} size={18} className="mt-0.5 shrink-0 text-brand-green" />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </section>

          <Link
            href="/organizer/dawrah"
            className="block rounded-xl bg-card p-5 ring-1 ring-foreground/10 transition hover:ring-primary/30"
          >
            <span className="block font-medium text-primary">Dawrah organizer sign-in</span>
            <span className="mt-1 block text-sm text-muted-foreground">Sign in to manage attendance</span>
          </Link>

          <Link
            href={dawrahVerifyPath}
            className="flex items-center gap-3 rounded-xl bg-card p-5 ring-1 ring-foreground/10 transition hover:ring-primary/30"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-tint text-primary">
              <HugeiconsIcon icon={Certificate01Icon} size={20} />
            </span>
            <span>
              <span className="block font-medium text-primary">Verify a certificate</span>
              <span className="block text-sm text-muted-foreground">Confirm a Dawrah certificate ID</span>
            </span>
          </Link>
        </aside>
      </div>
    </>
  );
}
