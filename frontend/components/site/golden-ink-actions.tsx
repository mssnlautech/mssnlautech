"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { buttonVariants } from "@/components/ui/button";
import { goldenInk, goldenInkStage, goldenInkSubmitPath } from "@/lib/content/golden-ink";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

const deadline = new Date(goldenInk.deadline).getTime();

/** Button down to the submission form on the Golden Ink page, on a deep-green background. */
export function GoldenInkActions({ className }: { className?: string }) {
  const now = useNow();
  // Before hydration the time is unknown, so assume entries are open until the stage says otherwise.
  const open = goldenInkStage === "open" && (now === null || now.getTime() < deadline);

  return (
    <div className={cn("flex flex-wrap items-center gap-3", className)}>
      {!open ? (
        <span
          aria-disabled="true"
          className={cn(buttonVariants({ size: "lg" }), "h-11 cursor-default bg-white/15 px-6 text-base text-white hover:bg-white/15")}
        >
          Submissions closed
        </span>
      ) : (
        <a
          href={goldenInkSubmitPath}
          className={cn(buttonVariants({ size: "lg" }), "h-11 bg-brand-lime px-6 text-base text-brand-deep hover:bg-brand-neon")}
        >
          Submit your essay
          <HugeiconsIcon icon={ArrowRight01Icon} data-icon="inline-end" />
        </a>
      )}
    </div>
  );
}
