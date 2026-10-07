"use client";

import { Children, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft01Icon, ArrowRight01Icon, PauseIcon, PlayIcon } from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";

// Above this many cards, dots get too small to tap, so show a counter and arrows instead.
const MAX_DOTS = 8;

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
function subscribeReducedMotion(onChange: () => void) {
  const mq = window.matchMedia(reducedMotionQuery);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
const useReducedMotion = () =>
  useSyncExternalStore(subscribeReducedMotion, () => window.matchMedia(reducedMotionQuery).matches, () => false);

/**
 * A swipeable, snapping row on phones that turns into a grid from `sm` up.
 * Swiping is plain CSS scroll-snap (smooth on low-end devices). With `autoPlayMs`, it
 * also advances on its own, with a timer bar showing when the next card is due. The
 * timer pauses while the member touches, hovers or focuses the carousel, while it is
 * off screen, when they press pause, and never runs for reduced-motion users.
 */
export function MobileCarousel({
  label,
  gridClassName,
  autoPlayMs,
  children,
}: {
  label: string;
  /** Grid classes applied from `sm` up, e.g. "sm:grid-cols-2 lg:grid-cols-4". */
  gridClassName: string;
  /** Advance to the next card every this many milliseconds (phones only). */
  autoPlayMs?: number;
  children: React.ReactNode;
}) {
  const items = Children.toArray(children);
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [interacting, setInteracting] = useState(false);
  const [stopped, setStopped] = useState(false); // pause button
  const [onScreen, setOnScreen] = useState(false);
  const reducedMotion = useReducedMotion();

  const canAutoPlay = !!autoPlayMs && items.length > 1 && !reducedMotion;
  const running = canAutoPlay && !stopped && !interacting && onScreen;

  useEffect(() => {
    const root = rootRef.current;
    if (!canAutoPlay || !root) return;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.4 });
    observer.observe(root);
    return () => observer.disconnect();
  }, [canAutoPlay]);

  function onScroll() {
    const track = trackRef.current;
    if (!track) return;
    const slides = [...track.children] as HTMLElement[];
    const left = track.scrollLeft;
    let nearest = 0;
    slides.forEach((slide, i) => {
      if (Math.abs(slide.offsetLeft - track.offsetLeft - left) < Math.abs(slides[nearest].offsetLeft - track.offsetLeft - left)) nearest = i;
    });
    setActive(nearest);
  }

  function goTo(i: number) {
    const index = (i + items.length) % items.length;
    const track = trackRef.current;
    const slide = track?.children[index] as HTMLElement | undefined;
    if (track && slide) track.scrollTo({ left: slide.offsetLeft - track.offsetLeft, behavior: reducedMotion ? "auto" : "smooth" });
    setActive(index);
  }

  // The timer bar is a CSS animation; when it finishes, move on. Pausing it pauses the
  // countdown too, so the bar and the carousel can never drift apart.
  const timer = canAutoPlay && (
    <span
      key={active}
      aria-hidden
      onAnimationEnd={() => goTo(active + 1)}
      className="absolute inset-0 origin-left rounded-full bg-primary"
      style={{ animation: `carousel-progress ${autoPlayMs}ms linear forwards`, animationPlayState: running ? "running" : "paused" }}
    />
  );

  return (
    <div
      ref={rootRef}
      aria-roledescription="carousel"
      aria-label={label}
      onPointerEnter={() => setInteracting(true)}
      onPointerLeave={() => setInteracting(false)}
      // Keyboard focus only: a tapped button keeps focus, which shouldn't stop the timer.
      onFocus={(e) => {
        if (e.target.matches(":focus-visible")) setInteracting(true);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setInteracting(false);
      }}
    >
      <div
        ref={trackRef}
        onScroll={onScroll}
        aria-live={running ? "off" : "polite"}
        className={cn(
          // Phone: full-bleed swipe row, next card peeking in from the edge.
          "-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          // Tablet and up: ordinary grid.
          "sm:mx-0 sm:grid sm:snap-none sm:overflow-visible sm:px-0 sm:pb-0",
          gridClassName,
        )}
      >
        {items.map((child, i) => (
          <div
            key={i}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${items.length}`}
            className="w-[78%] shrink-0 snap-start sm:w-auto"
          >
            {child}
          </div>
        ))}
      </div>

      {items.length > 1 && (
        <div className="mt-5 flex items-center justify-center gap-3 sm:hidden">
          {canAutoPlay && (
            <ControlButton label={stopped ? "Play slideshow" : "Pause slideshow"} onClick={() => setStopped((s) => !s)}>
              <HugeiconsIcon icon={stopped ? PlayIcon : PauseIcon} size={16} />
            </ControlButton>
          )}

          {items.length <= MAX_DOTS ? (
            <div className="flex items-center gap-2">
              {items.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => goTo(i)}
                  aria-label={`Show card ${i + 1}`}
                  aria-current={i === active}
                  className={cn(
                    "relative h-1.5 overflow-hidden rounded-full transition-all",
                    i === active ? "w-8 bg-primary/25" : "w-1.5 bg-primary/25",
                    i === active && !canAutoPlay && "bg-primary",
                  )}
                >
                  {i === active && timer}
                </button>
              ))}
            </div>
          ) : (
            <>
              <ControlButton label="Previous" onClick={() => goTo(active - 1)}>
                <HugeiconsIcon icon={ArrowLeft01Icon} size={16} />
              </ControlButton>
              <div className="flex flex-col items-center gap-1.5">
                <span className="text-sm font-medium tabular-nums text-primary">
                  {active + 1} / {items.length}
                </span>
                {canAutoPlay && <span className="relative block h-1 w-20 overflow-hidden rounded-full bg-primary/20">{timer}</span>}
              </div>
              <ControlButton label="Next" onClick={() => goTo(active + 1)}>
                <HugeiconsIcon icon={ArrowRight01Icon} size={16} />
              </ControlButton>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function ControlButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="grid size-9 place-items-center rounded-full border border-primary/20 text-primary transition hover:bg-brand-tint focus-visible:outline-2 focus-visible:outline-ring"
    >
      {children}
    </button>
  );
}
