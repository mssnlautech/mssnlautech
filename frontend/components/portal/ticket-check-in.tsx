"use client";

import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { Alert02Icon, ArrowDown01Icon, CancelCircleIcon, CheckmarkCircle02Icon, QrCodeScanIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/api/client";
import { formatEventWhen } from "@/lib/format";
import { checkInOutcome, parseTicketCode, type AdminEvent, type CheckInOutcome, type CheckInResponse } from "@/lib/ticketing";
import { cn } from "@/lib/utils";

// Reading QR codes from the camera. The browser's own reader where it has one (Chrome on Android
// and some desktops; not in TypeScript's DOM types). Elsewhere, iPhones and Firefox above all,
// jsQR reads frames drawn to a canvas; it is loaded only then. With no camera, the door types codes.
type QrDetector = { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> };
type QrDetectorClass = { new (options: { formats: string[] }): QrDetector; getSupportedFormats(): Promise<string[]> };

async function qrDetector(): Promise<QrDetector | null> {
  if (!navigator.mediaDevices?.getUserMedia) return null;
  return (await browserDetector()) ?? (await jsQrDetector());
}

async function browserDetector(): Promise<QrDetector | null> {
  const Detector = (globalThis as { BarcodeDetector?: QrDetectorClass }).BarcodeDetector;
  if (!Detector) return null;
  try {
    return (await Detector.getSupportedFormats()).includes("qr_code") ? new Detector({ formats: ["qr_code"] }) : null;
  } catch {
    return null;
  }
}

/** Frames are read at most this many pixels on their long side: plenty for a ticket held up to the camera, and quick on a phone. */
const JSQR_MAX_SIDE = 640;

async function jsQrDetector(): Promise<QrDetector | null> {
  try {
    const { default: jsQR } = await import("jsqr");
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    return {
      async detect(video) {
        const scale = Math.min(1, JSQR_MAX_SIDE / Math.max(video.videoWidth, video.videoHeight));
        const width = Math.round(video.videoWidth * scale);
        const height = Math.round(video.videoHeight * scale);
        if (!width || !height) return [];
        canvas.width = width;
        canvas.height = height;
        context.drawImage(video, 0, 0, width, height);
        // Tickets are dark on light (lib/portal/qr.ts), so inverted codes needn't be tried.
        const found = jsQR(context.getImageData(0, 0, width, height).data, width, height, { inversionAttempts: "dontInvert" });
        return found?.data ? [{ rawValue: found.data }] : [];
      },
    };
  } catch {
    return null;
  }
}

/** The same QR seen again this soon is the one still in front of the camera, not a second scan. */
const REPEAT_MS = 4_000;

/**
 * The door: scan each ticket's QR code with the phone's camera, or type the code, and see at a
 * glance whether to let the person in. The backend checks the role on every call (CHECKIN_ROLES
 * in backend/src/routes/events.ts) and decides each ticket.
 */
export function TicketCheckIn({ events, initialSlug }: { events: AdminEvent[]; initialSlug: string }) {
  const id = useId();
  const [slug, setSlug] = useState(initialSlug);
  const [checkedIn, setCheckedIn] = useState<Record<string, number>>(() => Object.fromEntries(events.map((e) => [e.slug, e.checkedIn])));
  /** undefined while the browser is asked whether it can read QR codes. */
  const [detector, setDetector] = useState<QrDetector | null>();
  const [camera, setCamera] = useState<"off" | "starting" | "on">("off");
  const [cameraError, setCameraError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<CheckInOutcome | null>(null);
  const [typed, setTyped] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastScan = useRef({ value: "", at: 0 });
  const event = events.find((e) => e.slug === slug);

  useEffect(() => {
    let cancelled = false;
    void qrDetector().then((d) => !cancelled && setDetector(d));
    return () => {
      cancelled = true;
    };
  }, []);

  // Let go of the camera when leaving the page.
  useEffect(() => {
    const streams = streamRef;
    return () => streams.current?.getTracks().forEach((track) => track.stop());
  }, []);

  async function checkIn(code: string | null) {
    if (!code) return show(checkInOutcome(null));
    setBusy(true);
    const res = await apiRequest<CheckInResponse>(`/api/admin/tickets/${code}/check-in`, { method: "POST", body: { eventSlug: slug } });
    setBusy(false);
    const result = checkInOutcome(code, res);
    if (result.kind === "checked_in") {
      setCheckedIn((counts) => ({ ...counts, [slug]: (counts[slug] ?? 0) + 1 }));
      setTyped("");
    }
    show(result);
  }

  function show(result: CheckInOutcome) {
    setOutcome(result);
    // A buzz to feel the answer, on phones that can (browsers allow it once the page has been tapped).
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(result.kind === "checked_in" ? 120 : [90, 60, 90]);
  }

  /** A QR value from the camera. false if it's the one just handled, still in view. */
  const onScanned = useEffectEvent((value: string) => {
    const now = Date.now();
    if (value === lastScan.current.value && now - lastScan.current.at < REPEAT_MS) return false;
    lastScan.current = { value, at: now };
    void checkIn(parseTicketCode(value));
    return true;
  });

  // Look for a QR code a few times a second, while nothing is on the screen.
  useEffect(() => {
    if (camera !== "on" || !detector || outcome || busy) return;
    const reader = detector;
    let stopped = false;
    let timer: number | undefined;
    async function scan() {
      const video = videoRef.current;
      if (video && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        const found = await reader.detect(video).catch(() => []);
        if (stopped) return;
        const value = found[0]?.rawValue;
        if (value && onScanned(value)) return;
      }
      if (!stopped) timer = window.setTimeout(scan, 150);
    }
    void scan();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [camera, detector, outcome, busy]);

  async function startCamera() {
    setCameraError(undefined);
    setCamera("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCamera("on");
    } catch (e) {
      stopCamera();
      setCameraError(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "Camera access was refused. Allow it in the browser's settings for this site, or type the code below."
          : "The camera didn't start. Type the code below instead.",
      );
    }
  }

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamera("off");
  }

  function next() {
    setOutcome(null);
    if (camera !== "on") inputRef.current?.focus();
  }

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor={`${id}-event`} className="text-xs font-medium text-muted-foreground">
          Event at this door
        </label>
        <span className="relative mt-1 block">
          <select
            id={`${id}-event`}
            value={slug}
            onChange={(e) => {
              setSlug(e.target.value);
              setOutcome(null);
            }}
            className="h-12 w-full appearance-none rounded-lg border border-input bg-card pr-9 pl-3 text-base font-medium text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {events.map((e) => (
              <option key={e.slug} value={e.slug}>
                {e.title} ({formatEventWhen(e.startsAt)})
              </option>
            ))}
          </select>
          <HugeiconsIcon icon={ArrowDown01Icon} size={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2" />
        </span>
        {event && (
          <p className="mt-1.5 text-sm text-muted-foreground">
            <strong className="font-semibold text-foreground">{checkedIn[slug] ?? 0}</strong> checked in of {event.ticketsIssued}{" "}
            {event.ticketsIssued === 1 ? "ticket" : "tickets"} · {event.venue}
          </p>
        )}
      </div>

      <section
        aria-label="Scanner"
        className={cn("relative grid place-items-center overflow-hidden rounded-2xl bg-brand-deep text-white", camera === "on" ? "aspect-square sm:aspect-video" : "min-h-72")}
      >
        <video ref={videoRef} muted playsInline className={cn("absolute inset-0 size-full object-cover", camera !== "on" && "hidden")} />
        {camera === "on" && !outcome && (
          <>
            <span aria-hidden className="absolute inset-[14%] rounded-3xl border-4 border-brand-lime/80" />
            <span className="absolute inset-x-0 bottom-3 text-center text-sm font-medium text-white drop-shadow">Hold the ticket&apos;s QR code in the frame</span>
          </>
        )}
        {camera !== "on" && !outcome && (
          <div className="flex max-w-sm flex-col items-center gap-3 p-6 text-center">
            <HugeiconsIcon icon={QrCodeScanIcon} size={48} className="text-brand-lime" />
            {detector === null ? (
              <p className="text-white/85">This browser can&apos;t use the camera here. Type the code printed under each QR code below.</p>
            ) : (
              <>
                <p className="text-white/85">Use the phone&apos;s camera to scan each ticket.</p>
                <Button
                  onClick={() => void startCamera()}
                  disabled={detector === undefined || camera === "starting"}
                  className="h-12 bg-brand-lime px-6 text-base text-brand-deep hover:bg-brand-lime/90"
                >
                  {camera === "starting" ? "Starting camera…" : "Start camera"}
                </Button>
              </>
            )}
            {cameraError && (
              <p role="alert" className="text-sm text-white">
                {cameraError}
              </p>
            )}
          </div>
        )}
        {busy && (
          <p role="status" className="absolute inset-0 grid place-items-center bg-brand-deep/80 text-xl font-semibold">
            Checking…
          </p>
        )}
        {/* In the flow, so the scanner grows to fit the result; positioned, so it covers the video. */}
        <div aria-live="assertive" className={cn(outcome ? "relative w-full place-self-stretch" : "sr-only")}>
          {outcome && <Outcome outcome={outcome} onNext={next} />}
        </div>
      </section>

      {camera === "on" && (
        <Button variant="outline" className="h-10 px-4" onClick={stopCamera}>
          Stop camera
        </Button>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void checkIn(parseTicketCode(typed));
        }}
        className="rounded-xl bg-card p-4 shadow-xs ring-1 ring-foreground/10"
      >
        <label htmlFor={`${id}-code`} className="text-sm font-medium">
          Type the code under the QR code
        </label>
        <div className="mt-2 flex gap-2">
          <Input
            ref={inputRef}
            id={`${id}-code`}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="T-0123456789ABCDEF"
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="h-12 bg-card font-mono text-base uppercase md:text-base"
          />
          <Button type="submit" disabled={busy || !typed.trim()} className="h-12 px-5 text-base">
            Check in
          </Button>
        </div>
      </form>
    </div>
  );
}

const LOOK: Record<CheckInOutcome["kind"], { icon: IconSvgElement; className: string; button: string }> = {
  checked_in: { icon: CheckmarkCircle02Icon, className: "bg-brand-green text-white", button: "bg-white text-brand-deep hover:bg-white/90" },
  already_checked_in: { icon: Alert02Icon, className: "bg-amber-400 text-amber-950", button: "bg-amber-950 text-white hover:bg-amber-950/90" },
  wrong_event: { icon: CancelCircleIcon, className: "bg-destructive text-white", button: "bg-white text-destructive hover:bg-white/90" },
  not_found: { icon: CancelCircleIcon, className: "bg-destructive text-white", button: "bg-white text-destructive hover:bg-white/90" },
  cancelled: { icon: CancelCircleIcon, className: "bg-destructive text-white", button: "bg-white text-destructive hover:bg-white/90" },
  not_a_ticket: { icon: CancelCircleIcon, className: "bg-destructive text-white", button: "bg-white text-destructive hover:bg-white/90" },
  failed: { icon: Alert02Icon, className: "bg-foreground text-background", button: "bg-background text-foreground hover:bg-background/90" },
};

function Outcome({ outcome, onNext }: { outcome: CheckInOutcome; onNext: () => void }) {
  const look = LOOK[outcome.kind];
  return (
    <div className={cn("flex size-full flex-col items-center justify-center gap-2 p-6 text-center", look.className)}>
      <HugeiconsIcon icon={look.icon} size={64} strokeWidth={2} />
      <p className="font-heading text-3xl font-bold sm:text-4xl">{outcome.title}</p>
      {outcome.name && <p className="text-2xl font-semibold">{outcome.name}</p>}
      <p className="max-w-md text-lg">{outcome.detail}</p>
      {outcome.code && <p className="font-mono text-sm opacity-80">{outcome.code}</p>}
      <Button autoFocus onClick={onNext} className={cn("mt-3 h-12 w-full max-w-xs text-base", look.button)}>
        Next ticket
      </Button>
    </div>
  );
}
