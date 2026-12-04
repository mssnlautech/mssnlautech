import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon, Award01Icon, PencilEdit02Icon } from "@hugeicons/core-free-icons";
import { HeroBackdrop } from "@/components/site/hero-backdrop";
import { buttonVariants } from "@/components/ui/button";
import { goldenInk, goldenInkAnnounced, goldenInkPath, goldenInkStage } from "@/lib/content/golden-ink";
import { cn } from "@/lib/utils";

const stageLine = {
  open: `Deadline: ${goldenInk.deadlineLabel}`,
  judging: "Submissions are closed. Judging is under way.",
  results: "The results are out.",
};

/** Before the announcement: the name and a hint of what is coming, nothing else. */
function GoldenInkTeaser({ className }: { className?: string }) {
  return (
    <section
      aria-labelledby="golden-ink-heading"
      className={cn("relative isolate overflow-hidden rounded-2xl bg-brand-deep p-8 text-white sm:p-12", className)}
    >
      <HeroBackdrop size="card" />
      <p className="text-sm font-medium uppercase tracking-widest text-brand-lime">Coming soon</p>
      <h2 id="golden-ink-heading" className="mt-1 max-w-2xl font-heading text-3xl font-semibold sm:text-4xl">
        {goldenInk.name}
      </h2>
      <p className="mt-4 max-w-2xl text-lg text-white/80">
        {goldenInk.tagline} Something for the writers and thinkers on campus is on its way. Sharpen your pen. Full
        details will be announced soon.
      </p>
      <p className="mt-6 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-sm font-medium">
        <HugeiconsIcon icon={PencilEdit02Icon} size={16} className="shrink-0 text-brand-lime" />
        Watch this space
      </p>
    </section>
  );
}

/** Golden Ink banner for the homepage and the Events page, linking to the full details. */
export function GoldenInkCta({ className }: { className?: string }) {
  if (!goldenInkAnnounced) return <GoldenInkTeaser className={className} />;
  return (
    <section
      aria-labelledby="golden-ink-heading"
      className={cn("relative isolate overflow-hidden rounded-2xl bg-brand-deep p-8 text-white sm:p-12", className)}
    >
      <HeroBackdrop size="card" />
      <p className="text-sm font-medium uppercase tracking-widest text-brand-lime">Essay competition</p>
      <h2 id="golden-ink-heading" className="mt-1 max-w-2xl font-heading text-3xl font-semibold sm:text-4xl">
        {goldenInk.name}
      </h2>
      <p className="mt-4 max-w-2xl text-lg text-white/80">
        {goldenInk.tagline} Pick one of three questions, write your best argument in {goldenInk.maxWords.toLocaleString("en-NG")}{" "}
        words or fewer, and compete for a prize.
      </p>

      <ul className="mt-6 flex flex-wrap gap-2">
        {goldenInk.categories.map((c) => (
          <li key={c.id} className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-sm">
            <HugeiconsIcon icon={Award01Icon} size={16} className="shrink-0 text-brand-lime" />
            <span className="font-semibold">{c.name}</span>
            <span className="text-white/75">{c.who}</span>
          </li>
        ))}
      </ul>

      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Link
          href={goldenInkPath}
          className={cn(buttonVariants({ size: "lg" }), "h-11 bg-brand-lime px-6 text-base text-brand-deep hover:bg-brand-neon")}
        >
          {goldenInkStage === "results" ? "See the results" : "Details & questions"}
          <HugeiconsIcon icon={ArrowRight01Icon} data-icon="inline-end" />
        </Link>
        <p className="text-sm font-medium text-white/80">{stageLine[goldenInkStage]}</p>
      </div>
    </section>
  );
}
