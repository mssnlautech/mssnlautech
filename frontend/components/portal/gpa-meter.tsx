"use client";

import { classification, formatGpa } from "@/lib/portal/gpa";
import type { GpaSummary } from "@/lib/portal/data";
import { GpaMask } from "@/components/portal/gpa-privacy";
import { useGpaHidden } from "@/lib/portal/use-gpa-hidden";

/**
 * CGPA against the 5-point scale, with the member's target marked on the track.
 * Respects the eye toggle: when hidden, the value, class and bar fill are all masked
 * (the bar alone would give the value away); the target stays visible.
 */
export function GpaMeter({ gpa }: { gpa: GpaSummary }) {
  const hidden = useGpaHidden();
  const pct = (v: number) => `${Math.min(100, Math.max(0, (v / gpa.scale) * 100))}%`;
  const gap = gpa.target - gpa.cgpa;

  return (
    <div>
      <p className="flex items-baseline gap-2">
        <span className="font-heading text-4xl font-semibold text-primary">{hidden ? <GpaMask /> : formatGpa(gpa.cgpa)}</span>
        <span className="text-sm text-muted-foreground">of {formatGpa(gpa.scale)}</span>
      </p>
      <p className="mt-1 text-sm font-medium">{hidden ? "Class hidden" : classification(gpa.cgpa)}</p>

      <div className="relative mt-8">
        {/* Target marker above the track */}
        <div className="absolute -top-6 -translate-x-1/2 text-xs font-medium whitespace-nowrap text-primary" style={{ left: pct(gpa.target) }}>
          Target {formatGpa(gpa.target)}
        </div>
        <div
          role="meter"
          aria-label="Cumulative GPA"
          aria-valuemin={0}
          aria-valuemax={gpa.scale}
          aria-valuenow={hidden ? undefined : gpa.cgpa}
          aria-valuetext={hidden ? "Hidden" : `${formatGpa(gpa.cgpa)} of ${formatGpa(gpa.scale)}, target ${formatGpa(gpa.target)}`}
          className="relative h-2.5 rounded-full bg-brand-green/15"
        >
          {!hidden && <div className="h-full rounded-full bg-brand-green" style={{ width: pct(gpa.cgpa) }} />}
          <div aria-hidden className="absolute -top-1 h-4.5 w-0.5 -translate-x-1/2 rounded-full bg-brand-deep" style={{ left: pct(gpa.target) }} />
        </div>
      </div>

      <p className="mt-4 text-sm text-muted-foreground">
        {hidden
          ? "Your GPA is hidden. Tap the eye to show it."
          : `${gap > 0 ? `${formatGpa(gap)} to reach your target.` : "You've reached your target. Keep it up!"} ${gpa.unitsCompleted} units completed.`}
      </p>
    </div>
  );
}
