import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon, CheckmarkCircle02Icon } from "@hugeicons/core-free-icons";
import { HeroBackdrop } from "@/components/site/hero-backdrop";
import { buttonVariants } from "@/components/ui/button";
import { hostelAreas, hostelCta } from "@/lib/content/hostels";
import { features } from "@/lib/features";
import { cn } from "@/lib/utils";

/** Hostel finder banner. `variant="page"` drops the "How it works" link and lists the areas covered. */
export function HostelCta({ variant = "home", className }: { variant?: "home" | "page"; className?: string }) {
  const headingId = `${hostelCta.anchor}-heading`;
  return (
    <section
      id={variant === "page" ? hostelCta.anchor : undefined}
      aria-labelledby={headingId}
      className={cn("relative isolate scroll-mt-20 overflow-hidden rounded-2xl bg-brand-deep p-8 text-white sm:p-12", className)}
    >
      <HeroBackdrop size="card" />
      <p className="text-sm font-medium uppercase tracking-widest text-brand-lime">{hostelCta.eyebrow}</p>
      <h2 id={headingId} className="mt-1 max-w-2xl font-heading text-3xl font-semibold sm:text-4xl">
        {hostelCta.title}
      </h2>
      <p className="mt-4 max-w-2xl text-lg text-white/80">{hostelCta.body}</p>

      <ul className="mt-6 grid gap-2 sm:grid-cols-3">
        {hostelCta.points.map((p) => (
          <li key={p} className="flex items-center gap-2 text-white/90">
            <HugeiconsIcon icon={CheckmarkCircle02Icon} size={18} className="shrink-0 text-brand-lime" />
            {p}
          </li>
        ))}
      </ul>

      {variant === "page" && (
        <p className="mt-6 text-white/80">
          <span className="font-medium text-white">Areas covered:</span> {hostelAreas.join(", ")}
        </p>
      )}

      <div className="mt-8 flex flex-wrap items-center gap-4">
        {features.memberPortal ? (
          <Link
            href={hostelCta.action.href}
            className={cn(buttonVariants({ size: "lg" }), "h-11 bg-brand-lime px-6 text-base text-brand-deep hover:bg-brand-neon")}
          >
            {hostelCta.action.label}
            <HugeiconsIcon icon={ArrowRight01Icon} data-icon="inline-end" />
          </Link>
        ) : (
          // Requests are made in the member portal, which isn't released yet.
          <span
            aria-disabled="true"
            className={cn(buttonVariants({ size: "lg" }), "h-11 cursor-default gap-2 bg-brand-lime px-6 text-base text-brand-deep hover:bg-brand-lime")}
          >
            {hostelCta.action.label}
            <span className="rounded-full bg-brand-deep px-2 py-0.5 text-[11px] font-semibold text-brand-lime">Coming soon</span>
          </span>
        )}
        {variant === "home" && (
          <Link href={hostelCta.learnMore.href} className="font-medium text-brand-lime hover:underline">
            {hostelCta.learnMore.label}
          </Link>
        )}
      </div>
    </section>
  );
}
