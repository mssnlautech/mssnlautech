import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowUpRight01Icon } from "@hugeicons/core-free-icons";
import { FlippingBook } from "@/components/site/eloquence-art";
import { buttonVariants } from "@/components/ui/button";
import { circleOfEloquence as c } from "@/lib/content/eloquence";
import { cn } from "@/lib/utils";

/** A light section with an open book turning its pages beside the description. */
export function EloquenceBook({ className }: { className?: string }) {
  return (
    <section
      aria-labelledby="eloquence-book-heading"
      className={cn("grid items-center gap-10 rounded-2xl border bg-card p-8 sm:p-12 md:grid-cols-[minmax(0,320px)_1fr]", className)}
    >
      <FlippingBook tone="light" className="mx-auto w-full max-w-xs" />
      <div>
        <p className="text-sm font-medium uppercase tracking-widest text-brand-green">{c.eyebrow}</p>
        <h2 id="eloquence-book-heading" className="mt-1 font-heading text-3xl font-semibold text-primary sm:text-4xl">
          {c.title}
        </h2>
        <p className="mt-4 max-w-xl text-lg text-muted-foreground">Think clearly, then write and speak with conviction.</p>
        <a
          href={c.action.href}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonVariants({ size: "lg" }), "mt-7 h-11 px-6 text-base")}
        >
          {c.action.label}
          <HugeiconsIcon icon={ArrowUpRight01Icon} data-icon="inline-end" />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      </div>
    </section>
  );
}
