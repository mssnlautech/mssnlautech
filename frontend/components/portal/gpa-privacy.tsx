"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { ViewIcon, ViewOffSlashIcon } from "@hugeicons/core-free-icons";
import { formatGpa } from "@/lib/portal/gpa";
import { setGpaHidden, useGpaHidden } from "@/lib/portal/use-gpa-hidden";
import { cn } from "@/lib/utils";

/** Eye button that shows or hides the GPA everywhere in the portal. */
export function GpaEyeToggle({ className }: { className?: string }) {
  const hidden = useGpaHidden();
  return (
    <button
      type="button"
      onClick={() => setGpaHidden(!hidden)}
      aria-pressed={hidden}
      aria-label={hidden ? "Show GPA" : "Hide GPA"}
      title={hidden ? "Show GPA" : "Hide GPA"}
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-brand-tint hover:text-primary",
        className,
      )}
    >
      <HugeiconsIcon icon={hidden ? ViewOffSlashIcon : ViewIcon} size={18} />
    </button>
  );
}

/**
 * Stands in for a hidden GPA: three dots drawn with CSS, sized to the surrounding text.
 * (Clash Display has no bullet glyph, so a "•" character renders in a fallback font.)
 */
export function GpaMask() {
  return (
    <span role="img" aria-label="Hidden" className="inline-flex h-[1lh] items-center gap-[0.18em] align-top">
      {[0, 1, 2].map((i) => (
        <span key={i} className="size-[0.32em] rounded-full bg-current" />
      ))}
    </span>
  );
}

/** A GPA figure that respects the eye toggle. */
export function GpaValue({ value }: { value: number }) {
  const hidden = useGpaHidden();
  return hidden ? <GpaMask /> : <span>{formatGpa(value)}</span>;
}
