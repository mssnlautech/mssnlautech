import { cn } from "@/lib/utils";

// Ring diameters per size, innermost first; the outermost ring is the faintest.
const ringSizes = {
  large: ["size-72", "size-112", "size-152", "size-192"], // homepage hero
  compact: ["size-48", "size-80", "size-112", "size-144"], // page title bands, footer
  card: ["size-28", "size-44", "size-60", "size-76"], // banners and cards
};

const glowSizes = {
  large: "-right-24 -bottom-40 size-120",
  compact: "-right-16 -bottom-32 size-80",
  card: "-right-12 -bottom-24 size-56",
};

/**
 * The site's decorative background for deep-green surfaces: a soft gradient with a set
 * of thin concentric circles rising from the right edge. Pure CSS, no JavaScript or
 * images. Place it inside a `relative isolate overflow-hidden` container (add the
 * container's own rounding); it sits at -z-10 and replaces the container's background.
 */
export function HeroBackdrop({ size = "large", className }: { size?: keyof typeof ringSizes; className?: string }) {
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0 -z-10 overflow-hidden", className)}>
      <div className="absolute inset-0 bg-linear-to-br from-brand-deep via-brand-deep to-[color-mix(in_oklch,var(--brand-green)_40%,var(--brand-deep))]" />
      <div className={cn("absolute rounded-full bg-brand-green/25 blur-3xl", glowSizes[size])} />

      {/* All rings share one centre on the right edge, so they read as half-circles. */}
      <div className={cn("absolute top-[60%]", size === "card" ? "right-0" : "right-[4%] max-sm:-right-16")}>
        {ringSizes[size].map((ring, i) => (
          <span
            key={ring}
            className={cn("absolute top-1/2 left-1/2 -translate-1/2 rounded-full border", ring, i === 0 ? "border-brand-lime/25" : "border-white/10")}
            style={{ opacity: 1 - i * 0.2 }}
          />
        ))}
      </div>
    </div>
  );
}
