import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/* Decorative book artwork for the Circle of Eloquence. The keyframes live in app/globals.css
   and stop under prefers-reduced-motion. */

const lines: CSSProperties = {
  backgroundImage: "repeating-linear-gradient(to bottom, rgb(13 82 57 / 0.18) 0 2px, transparent 2px 12px)",
};

function Page({ side, className }: { side: "left" | "right"; className?: string }) {
  return (
    <div className={cn("relative h-full w-full bg-[#fdfbf5]", side === "left" ? "rounded-l-md" : "rounded-r-md", className)}>
      <div className="absolute inset-x-[14%] inset-y-[16%]" style={lines} />
    </div>
  );
}

/** An open book whose right-hand page keeps turning. `tone` picks a cover that suits the background. */
export function FlippingBook({ tone = "dark", className }: { tone?: "dark" | "light"; className?: string }) {
  return (
    <div aria-hidden className={cn("relative aspect-8/5", className)} style={{ perspective: "1200px" }}>
      <div className={cn("absolute -inset-2.5 rounded-xl shadow-2xl", tone === "dark" ? "bg-brand-lime" : "bg-brand-deep")} />
      <div className="absolute inset-0 flex">
        <Page side="left" />
        <Page side="right" />
      </div>
      {/* The leaf's back looks like a left page, so its jump back to the start is invisible. */}
      <div className="book-leaf absolute inset-y-0 left-1/2 w-1/2">
        <Page side="right" className="absolute inset-0" />
        <Page side="left" className="absolute inset-0 transform-[rotateY(180deg)]" />
      </div>
      <div className="absolute inset-y-0 left-1/2 w-6 -translate-x-1/2 bg-linear-to-r from-transparent via-black/10 to-transparent" />
    </div>
  );
}
