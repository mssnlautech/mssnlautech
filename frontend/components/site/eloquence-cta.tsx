import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowUpRight01Icon, CheckmarkCircle02Icon } from "@hugeicons/core-free-icons";
import { HeroBackdrop } from "@/components/site/hero-backdrop";
import { buttonVariants } from "@/components/ui/button";
import { circleOfEloquence as c } from "@/lib/content/eloquence";
import { cn } from "@/lib/utils";

/** Banner for the Editorial Board's Circle of Eloquence programme, which lives on its own site. */
export function EloquenceCta({ className }: { className?: string }) {
  const headingId = `${c.anchor}-heading`;
  return (
    <section
      id={c.anchor}
      aria-labelledby={headingId}
      className={cn("relative isolate scroll-mt-20 overflow-hidden rounded-2xl bg-brand-deep p-8 text-white sm:p-12", className)}
    >
      <HeroBackdrop size="card" />
      <p className="text-sm font-medium uppercase tracking-widest text-brand-lime">{c.eyebrow}</p>
      <h2 id={headingId} className="mt-1 max-w-2xl font-heading text-3xl font-semibold sm:text-4xl">
        {c.title}
      </h2>
      <p className="mt-4 max-w-2xl text-lg text-white/80">{c.body}</p>

      <ul className="mt-6 grid gap-2 sm:grid-cols-3">
        {c.points.map((p) => (
          <li key={p} className="flex items-center gap-2 text-white/90">
            <HugeiconsIcon icon={CheckmarkCircle02Icon} size={18} className="shrink-0 text-brand-lime" />
            {p}
          </li>
        ))}
      </ul>

      <a
        href={c.action.href}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(buttonVariants({ size: "lg" }), "mt-8 h-11 bg-brand-lime px-6 text-base text-brand-deep hover:bg-brand-neon")}
      >
        {c.action.label}
        <HugeiconsIcon icon={ArrowUpRight01Icon} data-icon="inline-end" />
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    </section>
  );
}
