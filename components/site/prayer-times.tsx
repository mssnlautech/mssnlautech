"use client";

import { useSyncExternalStore } from "react";
import { CalculationMethod, Coordinates, Madhab, PrayerTimes, Qibla } from "adhan";
import { HugeiconsIcon } from "@hugeicons/react";
import { Mosque01Icon } from "@hugeicons/core-free-icons";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { TIME_ZONE, formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";

// LAUTECH, Ogbomoso (PRD §3.1).
const OGBOMOSO = new Coordinates(8.1337, 4.2436);
const QIBLA_BEARING = Math.round(Qibla(OGBOMOSO));

// TODO: confirm the calculation method the branch follows.
const params = CalculationMethod.MuslimWorldLeague();
params.madhab = Madhab.Shafi;

const PRAYERS = [
  { key: "fajr", label: "Fajr" },
  { key: "sunrise", label: "Sunrise" },
  { key: "dhuhr", label: "Dhuhr" },
  { key: "asr", label: "Asr" },
  { key: "maghrib", label: "Maghrib" },
  { key: "isha", label: "Isha" },
] as const;

type PrayerKey = (typeof PRAYERS)[number]["key"];

// A once-per-second clock. The server snapshot is null so the countdown never
// causes a hydration mismatch; it appears as soon as the page hydrates.
function subscribe(onTick: () => void) {
  const id = setInterval(onTick, 1000);
  return () => clearInterval(id);
}
const getSnapshot = () => Math.floor(Date.now() / 1000);
const getServerSnapshot = () => null;

// adhan reads the calendar date from the Date's local fields, so build it from
// the Lagos calendar date rather than the device's.
function lagosDay(now: Date, offsetDays = 0) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return new Date(get("year"), get("month") - 1, get("day") + offsetDays);
}

function formatCountdown(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

export function PrayerTimesCard({ className }: { className?: string }) {
  const seconds = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const now = seconds === null ? null : new Date(seconds * 1000);
  const today = new PrayerTimes(OGBOMOSO, lagosDay(now ?? new Date()), params);

  let next: { key: PrayerKey; label: string; at: Date; tomorrow: boolean } | null = null;
  if (now) {
    const upcoming = PRAYERS.find((p) => p.key !== "sunrise" && today[p.key] > now);
    next = upcoming
      ? { ...upcoming, at: today[upcoming.key], tomorrow: false }
      : { key: "fajr", label: "Fajr", at: new PrayerTimes(OGBOMOSO, lagosDay(now, 1), params).fajr, tomorrow: true };
  }

  return (
    <Card role="region" className={cn("gap-4 py-5 shadow-lg", className)} aria-labelledby="prayer-times-title">
      <CardHeader className="px-5">
        <CardTitle id="prayer-times-title" className="flex items-center gap-2 text-lg font-semibold text-primary">
          <HugeiconsIcon icon={Mosque01Icon} size={20} />
          Prayer times
        </CardTitle>
        <CardDescription>Ogbomoso · today</CardDescription>
      </CardHeader>

      <CardContent className="space-y-4 px-5">
        <div className="rounded-lg bg-brand-deep px-4 py-3 text-white">
          <p className="text-xs uppercase tracking-wider text-white/70">Next prayer</p>
          <p className="mt-1 flex items-baseline justify-between gap-3">
            <span className="font-heading text-2xl font-semibold text-brand-neon">{next?.label ?? "—"}</span>
            <span className="font-heading text-2xl tabular-nums">
              {next && now ? formatCountdown(next.at.getTime() - now.getTime()) : "--:--:--"}
            </span>
          </p>
        </div>

        <ul className="divide-y divide-border text-sm">
          {PRAYERS.map((p) => {
            const isNext = next !== null && !next.tomorrow && next.key === p.key;
            return (
              <li
                key={p.key}
                className={cn(
                  "flex justify-between py-2",
                  isNext && "font-semibold text-primary",
                  p.key === "sunrise" && "text-muted-foreground",
                )}
              >
                <span>{p.label}</span>
                <span className="tabular-nums">{formatTime(today[p.key])}</span>
              </li>
            );
          })}
        </ul>

        <div className="flex items-center gap-3 rounded-lg bg-brand-tint px-4 py-3">
          <svg viewBox="0 0 40 40" className="size-10 shrink-0" role="img" aria-label={`Qibla: ${QIBLA_BEARING}° from north`}>
            <circle cx="20" cy="20" r="18" fill="none" className="stroke-border" strokeWidth="2" />
            <text x="20" y="9" textAnchor="middle" className="fill-muted-foreground text-[6px] font-semibold">N</text>
            <path d="M20 7 L23.5 22 L20 19.5 L16.5 22 Z" className="fill-brand-green" transform={`rotate(${QIBLA_BEARING} 20 20)`} />
            <circle cx="20" cy="20" r="1.8" className="fill-primary" />
          </svg>
          <p className="text-sm">
            <span className="font-semibold text-primary">Qibla {QIBLA_BEARING}°</span>
            <span className="block text-muted-foreground">from north (north-east)</span>
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
