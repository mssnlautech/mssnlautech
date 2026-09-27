"use client";

import { Children, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * A swipeable, snapping row on phones that turns into a grid from `sm` up.
 * Swiping is plain CSS scroll-snap (smooth on low-end devices); the dots track the
 * current card and jump to a card when tapped.
 */
export function MobileCarousel({
  label,
  gridClassName,
  children,
}: {
  label: string;
  /** Grid classes applied from `sm` up, e.g. "sm:grid-cols-2 lg:grid-cols-4". */
  gridClassName: string;
  children: React.ReactNode;
}) {
  const items = Children.toArray(children);
  const trackRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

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
    const track = trackRef.current;
    const slide = track?.children[i] as HTMLElement | undefined;
    if (track && slide) track.scrollTo({ left: slide.offsetLeft - track.offsetLeft, behavior: "smooth" });
  }

  return (
    <div aria-roledescription="carousel" aria-label={label}>
      <div
        ref={trackRef}
        onScroll={onScroll}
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
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${items.length}`}
            className="w-[78%] shrink-0 snap-start sm:w-auto"
          >
            {child}
          </div>
        ))}
      </div>

      {items.length > 1 && (
        <div className="mt-5 flex justify-center gap-2 sm:hidden">
          {items.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => goTo(i)}
              aria-label={`Show card ${i + 1}`}
              aria-current={i === active}
              className={cn("h-1.5 rounded-full transition-all", i === active ? "w-6 bg-primary" : "w-1.5 bg-primary/25")}
            />
          ))}
        </div>
      )}
    </div>
  );
}
