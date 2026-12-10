import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon, Calendar03Icon, Certificate01Icon } from "@hugeicons/core-free-icons";
import { HeroBackdrop } from "@/components/site/hero-backdrop";
import { buttonVariants } from "@/components/ui/button";
import { dawrah, dawrahExamPath, dawrahPath, dawrahVerifyPath } from "@/lib/content/dawrah";
import { cn } from "@/lib/utils";

/** Dawrah attendance & certificate banner for the Events page. */
export function DawrahCta({ className }: { className?: string }) {
  return (
    <section
      aria-labelledby="dawrah-heading"
      className={cn("relative isolate overflow-hidden rounded-2xl bg-brand-deep p-8 text-white sm:p-12", className)}
    >
      <HeroBackdrop size="card" />
      <p className="text-sm font-medium uppercase tracking-widest text-brand-lime">3-Day Programme</p>
      <h2 id="dawrah-heading" className="mt-1 max-w-2xl font-heading text-3xl font-semibold sm:text-4xl">
        {dawrah.name}
      </h2>
      <p className="mt-4 max-w-2xl text-lg text-white/80">
        {dawrah.tagline} Mark your daily attendance with your official name, Gmail, and phone number. Attending at least{" "}
        {dawrah.minDays} of the {dawrah.totalDays} days and passing the Dawrah exam unlocks your verifiable certificate.
      </p>

      <ul className="mt-6 flex flex-wrap gap-2">
        <li className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-sm">
          <HugeiconsIcon icon={Calendar03Icon} size={16} className="shrink-0 text-brand-lime" />
          <span>3 days (Day 1 – Day 3)</span>
        </li>
        <li className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-sm">
          <HugeiconsIcon icon={Certificate01Icon} size={16} className="shrink-0 text-brand-lime" />
          <span>At least {dawrah.minDays} of {dawrah.totalDays} days + the exam for certificate</span>
        </li>
      </ul>

      <div className="mt-8 flex flex-wrap items-center gap-4">
        <Link
          href={dawrahPath}
          className={cn(buttonVariants({ size: "lg" }), "h-11 bg-brand-lime px-6 text-base text-brand-deep hover:bg-brand-neon")}
        >
          Attendance & certificate
          <HugeiconsIcon icon={ArrowRight01Icon} data-icon="inline-end" />
        </Link>
        <Link
          href={dawrahExamPath}
          className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-11 border-white/25 bg-white/10 px-5 text-base text-white hover:bg-white/20 hover:text-white")}
        >
          Take the exam
        </Link>
        <Link
          href={dawrahVerifyPath}
          className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-11 border-white/25 bg-white/10 px-5 text-base text-white hover:bg-white/20 hover:text-white")}
        >
          Verify a certificate
        </Link>
      </div>
    </section>
  );
}
