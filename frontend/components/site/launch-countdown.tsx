"use client";

import { useNow } from "@/lib/use-now";

function split(ms: number) {
  const s = Math.floor(ms / 1000);
  return { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 };
}

/** Big countdown to the launch moment, for the coming-soon page. Never shows negative time. */
export function LaunchCountdown({ target, title }: { target: string; title: string }) {
  const now = useNow();

  // Before hydration the time is unknown, so the digits are blank rather than wrong.
  const msLeft = now ? new Date(target).getTime() - now.getTime() : null;

  if (msLeft !== null && msLeft <= 0) {
    return (
      <p role="status" className="rounded-2xl border border-brand-lime/40 bg-brand-lime/10 px-5 py-6 font-heading text-2xl font-semibold text-brand-neon sm:text-3xl">
        Launch day is here. The site opens very soon, in shaa Allah.
      </p>
    );
  }

  const parts = msLeft !== null ? split(msLeft) : null;
  const units = [
    { label: "Days", value: parts?.days },
    { label: "Hours", value: parts?.hours },
    { label: "Minutes", value: parts?.minutes },
    { label: "Seconds", value: parts?.seconds },
  ];

  return (
    <div>
      {parts && (
        <p className="sr-only">
          {parts.days} days, {parts.hours} hours and {parts.minutes} minutes until {title}.
        </p>
      )}
      <ol aria-hidden className="grid grid-cols-4 gap-2 sm:gap-4">
        {units.map((u, i) => (
          <li
            key={u.label}
            className={
              "rounded-2xl border bg-white/5 px-1 py-4 text-center backdrop-blur-sm sm:py-6 " +
              (i === units.length - 1 ? "border-brand-lime/40" : "border-white/15")
            }
          >
            <span className="block font-heading text-4xl font-semibold tabular-nums text-brand-neon sm:text-6xl">
              {u.value === undefined ? "--" : String(u.value).padStart(2, "0")}
            </span>
            <span className="mt-1 block text-[10px] uppercase tracking-wider text-white/70 sm:text-sm sm:tracking-widest">{u.label}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
