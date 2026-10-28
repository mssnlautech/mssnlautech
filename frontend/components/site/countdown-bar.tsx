"use client";

import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon, Calendar03Icon } from "@hugeicons/core-free-icons";
import { activeCountdown, countdowns } from "@/lib/content/countdowns";
import { TIME_ZONE } from "@/lib/format";
import { useNow } from "@/lib/use-now";

const dateLabel = new Intl.DateTimeFormat("en-NG", { weekday: "short", day: "numeric", month: "short", timeZone: TIME_ZONE });

function split(ms: number) {
  const s = Math.floor(ms / 1000);
  return { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 };
}

/** Site-wide bar counting down to the next major date (lib/content/countdowns.ts). */
export function CountdownBar() {
  const now = useNow();

  // Before hydration the time is unknown, so render the soonest countdown with blank digits.
  const active = now ? activeCountdown(now) : null;
  if (now && !active) return null;
  const countdown = active?.countdown ?? [...countdowns].sort((a, b) => a.target.localeCompare(b.target))[0];
  if (!countdown) return null;

  const parts = active?.phase === "counting" ? split(active.msLeft) : null;
  const units = [
    { label: "days", short: "d", value: parts?.days },
    { label: "hours", short: "h", value: parts?.hours },
    { label: "minutes", short: "m", value: parts?.minutes },
    { label: "seconds", short: "s", value: parts?.seconds },
  ];

  return (
    <section aria-label={`Countdown to ${countdown.title}`} className="bg-brand-lime text-brand-deep">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2">
        {countdown.teaser ? (
          <>
            <p className="flex min-w-0 items-center gap-2 text-sm">
              <HugeiconsIcon icon={Calendar03Icon} size={18} className="hidden shrink-0 sm:block" />
              <span className="truncate font-semibold">{countdown.title}</span>
            </p>
            <span className="shrink-0 rounded-md bg-brand-deep px-2 py-1 font-heading text-xs font-semibold uppercase tracking-wide text-brand-neon sm:text-sm">
              Coming soon
            </span>
          </>
        ) : active?.phase === "today" ? (
          <p className="flex items-center gap-2 text-sm font-semibold">
            <HugeiconsIcon icon={Calendar03Icon} size={18} className="shrink-0" />
            {countdown.todayMessage}
          </p>
        ) : (
          <>
            <p className="flex min-w-0 items-center gap-2 text-sm">
              <HugeiconsIcon icon={Calendar03Icon} size={18} className="hidden shrink-0 sm:block" />
              <span className="truncate">
                <span className="font-semibold">{countdown.title}</span>
                <span className="hidden sm:inline"> · {dateLabel.format(new Date(countdown.target))}</span>
              </span>
            </p>

            {parts && (
              <p className="sr-only">
                {parts.days} days, {parts.hours} hours and {parts.minutes} minutes until {countdown.title}.
              </p>
            )}
            <ol aria-hidden className="flex shrink-0 items-center gap-1 sm:gap-1.5">
              {units.map((u) => (
                <li key={u.label} className="flex items-baseline gap-0.5 rounded-md bg-brand-deep px-1.5 py-1 text-white sm:px-2">
                  <span className="min-w-[2ch] text-center font-heading text-sm font-semibold tabular-nums text-brand-neon sm:text-base">
                    {u.value === undefined ? "--" : String(u.value).padStart(2, "0")}
                  </span>
                  <span className="text-[10px] text-white/70 sm:hidden">{u.short}</span>
                  <span className="hidden text-xs text-white/70 sm:inline">{u.label}</span>
                </li>
              ))}
            </ol>
          </>
        )}

        {countdown.link && (
          <Link
            href={countdown.link.href}
            className="hidden shrink-0 items-center gap-1 text-sm font-semibold underline-offset-4 hover:underline md:inline-flex"
          >
            {countdown.link.label}
            <HugeiconsIcon icon={ArrowRight01Icon} size={16} />
          </Link>
        )}
      </div>
    </section>
  );
}
