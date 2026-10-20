"use client";

import { useEffect, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Compass01Icon } from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";

type Status = "idle" | "starting" | "live" | "unsupported" | "denied";

// iOS Safari adds these to DeviceOrientationEvent.
type IosOrientationEvent = DeviceOrientationEvent & { webkitCompassHeading?: number };
type IosOrientationEventStatic = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<"granted" | "denied"> };

/** How close (in degrees) counts as facing the Qibla. */
const ALIGNED_WITHIN = 5;

/** Compass heading (degrees clockwise from north) from an orientation event, or null if it isn't absolute. */
function headingFrom(e: DeviceOrientationEvent) {
  const ios = (e as IosOrientationEvent).webkitCompassHeading;
  if (typeof ios === "number") return ios;
  // Android: alpha is counter-clockwise from north, but only when the reading is absolute.
  if (e.absolute && e.alpha !== null) return (360 - e.alpha) % 360;
  return null;
}

/**
 * Qibla direction. Shows the fixed bearing from north, and on phones with a compass the
 * member can tap "Use compass" so the arrow turns with the phone to point at the Qibla.
 */
export function QiblaCompass({ bearing }: { bearing: number }) {
  const [status, setStatus] = useState<Status>("idle");
  const [heading, setHeading] = useState<number | null>(null);
  const stopRef = useRef<() => void>(undefined);

  useEffect(() => () => stopRef.current?.(), []);

  async function start() {
    const Orientation = window.DeviceOrientationEvent as IosOrientationEventStatic | undefined;
    if (!Orientation) return setStatus("unsupported");

    // iOS 13+ asks the member first, and only from a tap.
    if (typeof Orientation.requestPermission === "function") {
      try {
        if ((await Orientation.requestPermission()) !== "granted") return setStatus("denied");
      } catch {
        return setStatus("denied");
      }
    }

    setStatus("starting");
    let frame = 0;
    const onOrientation = (e: DeviceOrientationEvent) => {
      const h = headingFrom(e);
      if (h === null) return;
      // Account for the screen being rotated to landscape.
      const screenAngle = screen.orientation?.angle ?? 0;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        setHeading((h + screenAngle) % 360);
        setStatus("live");
      });
    };
    // Chrome on Android reports true north on this event; iOS uses the plain one.
    const events = ["deviceorientationabsolute", "deviceorientation"] as const;
    events.forEach((name) => window.addEventListener(name, onOrientation as EventListener));
    // Laptops expose the API but never send a reading.
    const timeout = window.setTimeout(() => setStatus((s) => (s === "starting" ? "unsupported" : s)), 2500);
    stopRef.current = () => {
      events.forEach((name) => window.removeEventListener(name, onOrientation as EventListener));
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
    };
  }

  function stop() {
    stopRef.current?.();
    setStatus("idle");
    setHeading(null);
  }

  const live = status === "live" && heading !== null;
  // Live: where the Qibla is relative to the top of the phone. Otherwise: relative to north.
  const arrowAngle = live ? (bearing - heading + 360) % 360 : bearing;
  const offBy = Math.min(arrowAngle, 360 - arrowAngle);
  const aligned = live && offBy <= ALIGNED_WITHIN;

  return (
    <div className={cn("rounded-lg px-4 py-3 transition-colors", aligned ? "bg-brand-deep text-white" : "bg-brand-tint")}>
      <div className="flex items-center gap-3">
        <svg viewBox="0 0 40 40" className="size-12 shrink-0" role="img" aria-label={live ? `Qibla is ${Math.round(arrowAngle)}° clockwise from the top of your phone` : `Qibla: ${bearing}° from north`}>
          <circle cx="20" cy="20" r="18" fill="none" className={aligned ? "stroke-brand-lime" : "stroke-border"} strokeWidth="2" />
          {/* "N" marks north when static, and where north is when live. */}
          <g transform={live ? `rotate(${(360 - heading) % 360} 20 20)` : undefined}>
            <text x="20" y="9" textAnchor="middle" className={cn("text-[6px] font-semibold", aligned ? "fill-white/70" : "fill-muted-foreground")}>
              N
            </text>
          </g>
          <path
            d="M20 7 L23.5 22 L20 19.5 L16.5 22 Z"
            className={aligned ? "fill-brand-lime" : "fill-brand-green"}
            transform={`rotate(${arrowAngle} 20 20)`}
          />
          <circle cx="20" cy="20" r="1.8" className={aligned ? "fill-white" : "fill-primary"} />
        </svg>

        <div className="min-w-0 flex-1 text-sm" aria-live="polite">
          {aligned ? (
            <p className="font-semibold text-brand-lime">You&apos;re facing the Qibla</p>
          ) : live ? (
            <>
              <p className="font-semibold text-primary">Turn {arrowAngle <= 180 ? "right" : "left"} {Math.round(offBy)}°</p>
              <p className="text-muted-foreground">Hold your phone flat, away from metal.</p>
            </>
          ) : (
            <>
              <p className="font-semibold text-primary">Qibla {bearing}°</p>
              <p className="text-muted-foreground">
                {status === "unsupported"
                  ? "No compass on this device. Face this far clockwise from north."
                  : status === "denied"
                    ? "Compass access was blocked. Allow motion access to use it."
                    : status === "starting"
                      ? "Starting compass…"
                      : "from north (east-north-east)"}
              </p>
            </>
          )}
        </div>
      </div>

      {status !== "unsupported" && (
        <button
          type="button"
          onClick={live || status === "starting" ? stop : start}
          className={cn(
            "mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg text-sm font-medium transition",
            aligned ? "bg-white/10 text-white hover:bg-white/20" : "bg-card text-primary ring-1 ring-primary/20 hover:bg-white",
          )}
        >
          <HugeiconsIcon icon={Compass01Icon} size={16} />
          {live || status === "starting" ? "Stop compass" : "Use compass"}
        </button>
      )}
    </div>
  );
}
