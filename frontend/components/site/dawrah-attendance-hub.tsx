"use client";

import { useEffect, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";
import { Calendar03Icon, Cancel01Icon, CheckmarkCircle02Icon, LockKeyIcon, Task01Icon } from "@hugeicons/core-free-icons";
import { FormNotice, SelectField, TextField } from "@/components/auth/form-fields";
import { Turnstile, type TurnstileHandle } from "@/components/auth/turnstile";
import { DawrahCertificateCard, type DawrahCertificateData } from "@/components/site/dawrah-certificate-card";
import { DawrahDataTerms } from "@/components/site/dawrah-data-terms";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api/client";
import { failureState } from "@/lib/auth/form-state";
import { useFormSubmit } from "@/lib/auth/use-form-submit";
import { dawrah, dawrahExamPath } from "@/lib/content/dawrah";
import { cn } from "@/lib/utils";

type DayStatus = {
  dayNumber: number;
  title: string;
  isOpen: boolean;
};

type PublicStatusResponse = {
  totalDays: number;
  thresholdPercent: number;
  days: DayStatus[];
};

/** The attendee's Dawrah exam, when an exam is set up (older backends omit it). */
type ExamProgress = {
  required: boolean;
  status: "not_taken" | "in_progress" | "submitted";
  passed: boolean | null;
  score: number | null;
  total: number | null;
  percent: number | null;
  passPercent: number;
};

type AttendeeProgress = {
  officialName: string;
  email: string;
  attendedDays: number;
  totalDays: number;
  percentage: number;
  thresholdPercent: number;
  /** Attendance AND (no exam required, or passed). */
  eligible: boolean;
  /** Attended the minimum days (older backends omit it). */
  attendanceEligible?: boolean;
  exam?: ExamProgress | null;
  /** False until organisers release certificates after Day 3 (older backends omit it). */
  certificatesReleased?: boolean;
  days: Array<{ dayNumber: number; title: string; present: boolean }>;
  certificate: DawrahCertificateData | null;
};

type Mode = "checkin" | "lookup";

export function DawrahAttendanceHub() {
  const [mode, setMode] = useState<Mode>("checkin");
  const [status, setStatus] = useState<PublicStatusResponse | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let active = true;
    void apiRequest<PublicStatusResponse>("/api/dawrah/status").then((res) => {
      if (!active) return;
      if (res.ok) setStatus(res.data);
      else setLoadError(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const openDays = status?.days.filter((d) => d.isOpen) ?? [];

  return (
    <div className="space-y-6">
      <div role="tablist" aria-label="Dawrah attendance actions" className="inline-flex rounded-xl bg-brand-tint p-1 print:hidden">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "checkin"}
          onClick={() => setMode("checkin")}
          className={cn(
            "rounded-lg px-4 py-2 text-sm font-medium transition",
            mode === "checkin" ? "bg-primary text-primary-foreground shadow-xs" : "text-primary hover:bg-white/60",
          )}
        >
          Mark attendance
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "lookup"}
          onClick={() => setMode("lookup")}
          className={cn(
            "rounded-lg px-4 py-2 text-sm font-medium transition",
            mode === "lookup" ? "bg-primary text-primary-foreground shadow-xs" : "text-primary hover:bg-white/60",
          )}
        >
          Check status & certificate
        </button>
      </div>

      {status && (
        <ul className="grid gap-3 sm:grid-cols-3 print:hidden">
          {status.days.map((d) => (
            <li
              key={d.dayNumber}
              className="flex items-center justify-between rounded-xl bg-card px-4 py-3 text-sm ring-1 ring-foreground/10"
            >
              <span className="flex items-center gap-2 font-medium text-primary">
                <HugeiconsIcon icon={Calendar03Icon} size={16} />
                {d.title}
              </span>
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                  d.isOpen ? "bg-brand-green/15 text-brand-green" : "bg-muted text-muted-foreground",
                )}
              >
                {d.isOpen ? "Open now" : "Closed"}
              </span>
            </li>
          ))}
        </ul>
      )}

      {loadError && (
        <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive print:hidden">
          We couldn&apos;t load today&apos;s attendance status. Please refresh the page in a moment.
        </p>
      )}

      {mode === "checkin" ? (
        <CheckInForm days={status?.days ?? []} openDays={openDays} loadingStatus={!status && !loadError} onSwitchToLookup={() => setMode("lookup")} />
      ) : (
        <LookupForm />
      )}

      <DawrahDataTerms />
    </div>
  );
}

function CheckInForm({
  days,
  openDays,
  loadingStatus,
  onSwitchToLookup,
}: {
  days: DayStatus[];
  openDays: DayStatus[];
  loadingStatus: boolean;
  onSwitchToLookup: () => void;
}) {
  const turnstile = useRef<TurnstileHandle>(null);
  const { state, pending, run } = useFormSubmit();
  const [selectedDay, setSelectedDay] = useState<string>("");
  const [result, setResult] = useState<{ status: string; progress: AttendeeProgress } | null>(null);
  const effectiveDay = selectedDay || (openDays[0] ? String(openDays[0].dayNumber) : "");

  if (loadingStatus) {
    return (
      <div className="rounded-xl bg-card p-6 text-muted-foreground ring-1 ring-foreground/10 sm:p-8">
        Loading today&apos;s check-in window…
      </div>
    );
  }

  if (days.length > 0 && openDays.length === 0 && !result) {
    return (
      <div className="rounded-xl bg-brand-tint p-6 sm:p-8">
        <p className="font-heading text-xl font-semibold text-primary">Check-in is currently closed</p>
        <p className="mt-2 text-muted-foreground">
          Attendance opens during each day&apos;s venue session with a daily check-in code. Already checked in? You can check your attendance and certificate anytime.
        </p>
        <Button type="button" size="lg" onClick={onSwitchToLookup} className="mt-5 h-11 px-6">
          Check my attendance & certificate
        </Button>
      </div>
    );
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();

    void run(async () => {
      const token = turnstile.current?.token();
      if (!token) {
        return { status: "error", message: "Please complete the security check, then press Mark attendance again." };
      }

      const res = await apiRequest<{ status: string; progress: AttendeeProgress }>("/api/dawrah/check-in", {
        method: "POST",
        body: {
          dayNumber: Number(effectiveDay || form.get("dayNumber")),
          officialName: text("officialName"),
          email: text("email"),
          phoneNumber: text("phoneNumber"),
          checkInCode: text("checkInCode"),
          turnstileToken: token,
        },
      });
      turnstile.current?.reset();
      if (!res.ok) return failureState(res.error);
      setResult(res.data);
    });
  }

  if (result) {
    return (
      <div className="space-y-8">
        <div role="status" className="rounded-xl bg-card p-6 shadow-xs ring-2 ring-brand-green sm:p-8 print:hidden">
          <p className="flex items-center gap-2 font-heading text-xl font-semibold text-brand-green">
            <HugeiconsIcon icon={CheckmarkCircle02Icon} size={26} className="shrink-0" />
            {result.status === "already_checked_in" ? "Your attendance for this day is already recorded" : "Attendance recorded successfully"}
          </p>
          <p className="mt-2 text-muted-foreground">
            Recorded for <span className="font-medium text-foreground">{result.progress.officialName}</span> ({result.progress.email}).
          </p>
          <ProgressPanel progress={result.progress} />
          <Button type="button" variant="outline" size="lg" onClick={() => setResult(null)} className="mt-6 h-10 px-4">
            Check in another person
          </Button>
        </div>

        {result.progress.certificate && <DawrahCertificateCard certificate={result.progress.certificate} />}
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6 rounded-xl bg-card p-6 shadow-xs ring-1 ring-foreground/10 sm:p-8">
      <FormNotice state={state} />

      <SelectField
        name="dayNumber"
        label="Dawrah day"
        state={state}
        value={effectiveDay}
        onChange={(e) => setSelectedDay(e.target.value)}
        placeholder="Choose day…"
        options={openDays.map((d) => ({ value: String(d.dayNumber), label: d.title }))}
        required
      />

      <TextField
        name="officialName"
        label="Official name"
        state={state}
        autoComplete="name"
        maxLength={120}
        description="Write your full official name exactly as you want it printed on your certificate."
        required
      />

      <div className="grid gap-6 sm:grid-cols-2">
        <TextField
          name="email"
          label="Gmail address"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="yourname@gmail.com"
          maxLength={254}
          state={state}
          description="Use the exact same Gmail across all 3 days (including Day 1)."
          required
        />
        <TextField
          name="phoneNumber"
          label="Phone number"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="08012345678"
          maxLength={24}
          state={state}
          required
        />
      </div>

      <TextField
        name="checkInCode"
        label="Today's venue check-in code"
        autoComplete="off"
        autoCapitalize="characters"
        maxLength={32}
        state={state}
        description="Announced at the Dawrah venue during the session."
        className="font-mono uppercase tracking-wider"
        required
      />

      <Turnstile ref={turnstile} action="dawrah-checkin" />

      <div className="space-y-3">
        <Button type="submit" size="lg" disabled={pending} className="h-11 px-6 text-base">
          {pending ? "Recording attendance…" : "Mark attendance"}
        </Button>
        <p className="text-sm text-muted-foreground">
          By marking attendance you agree to{" "}
          <a href="#dawrah-terms" className="font-medium text-primary underline-offset-4 hover:underline">
            how we use your details
          </a>
          . We never share them with third parties or advertisers.
        </p>
      </div>
    </form>
  );
}

function LookupForm() {
  const turnstile = useRef<TurnstileHandle>(null);
  const { state, pending, run } = useFormSubmit();
  const [progress, setProgress] = useState<AttendeeProgress | null>(null);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();

    void run(async () => {
      const token = turnstile.current?.token();
      if (!token) {
        return { status: "error", message: "Please complete the security check, then press Check status again." };
      }

      const res = await apiRequest<{ progress: AttendeeProgress }>("/api/dawrah/lookup", {
        method: "POST",
        body: { email, turnstileToken: token },
      });
      turnstile.current?.reset();
      if (!res.ok) {
        setProgress(null);
        return failureState(res.error);
      }
      setProgress(res.data.progress);
    });
  }

  return (
    <div className="space-y-8">
      <form onSubmit={onSubmit} className="space-y-6 rounded-xl bg-card p-6 shadow-xs ring-1 ring-foreground/10 sm:p-8 print:hidden">
        <FormNotice state={state} />
        <TextField
          name="email"
          label="Gmail address"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="yourname@gmail.com"
          maxLength={254}
          state={state}
          description="Enter the Gmail address you used for Day 1 or your venue check-ins."
          required
        />
        <Turnstile ref={turnstile} action="dawrah-lookup" />
        <Button type="submit" size="lg" disabled={pending} className="h-11 px-6 text-base">
          {pending ? "Checking record…" : "Check my attendance"}
        </Button>
      </form>

      {progress && (
        <div className="space-y-8">
          <div className="rounded-xl bg-card p-6 shadow-xs ring-1 ring-foreground/10 sm:p-8 print:hidden">
            <h2 className="font-heading text-2xl font-semibold text-primary">{progress.officialName}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{progress.email}</p>
            <ProgressPanel progress={progress} />
          </div>

          {progress.certificate ? (
            <DawrahCertificateCard certificate={progress.certificate} />
          ) : (
            <div className="flex items-start gap-3 rounded-xl bg-brand-tint p-6 text-primary print:hidden">
              <HugeiconsIcon icon={LockKeyIcon} size={22} className="mt-0.5 shrink-0" />
              <div>
                {progress.certificatesReleased === false ? (
                  <>
                    <p className="font-heading text-lg font-semibold">Certificates open after Day 3</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Certificates are released once the Dawrah ends. Attend every day, then come back here with the same Gmail
                      address to get yours.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-heading text-lg font-semibold">Certificate not unlocked yet</p>
                    <ul className="mt-1 space-y-1 text-sm text-muted-foreground">
                      {!attendanceMet(progress) && (
                        <li>
                          You have attended {progress.attendedDays} of {progress.totalDays} days. You need at least {dawrah.minDays} of the{" "}
                          {progress.totalDays} days.
                        </li>
                      )}
                      {examMissing(progress) && (
                        <li>
                          {examMissingText(progress.exam!)}{" "}
                          <Link href={dawrahExamPath} className="font-medium text-primary underline-offset-4 hover:underline">
                            Go to the exam
                          </Link>
                        </li>
                      )}
                    </ul>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Attended enough days (older backends send only `eligible`, which then means the same). */
function attendanceMet(progress: AttendeeProgress) {
  return progress.attendanceEligible ?? progress.attendedDays >= dawrah.minDays;
}

/** An exam is required and not passed yet. */
function examMissing(progress: AttendeeProgress) {
  return Boolean(progress.exam?.required && !progress.exam.passed);
}

function examMissingText(exam: ExamProgress) {
  if (exam.status === "submitted") {
    return `Your exam score was ${exam.percent ?? 0}%, below the pass mark of ${exam.passPercent}%.`;
  }
  if (exam.status === "in_progress") return "You started the Dawrah exam but haven't submitted it yet.";
  return exam.passPercent > 0 ? "You also need to pass the Dawrah exam." : "You also need to take the Dawrah exam.";
}

function ProgressPanel({ progress }: { progress: AttendeeProgress }) {
  // While certificates are held back, don't tell anyone they already qualify: Day 3 still counts.
  const locked = progress.certificatesReleased === false;
  const missing =
    attendanceMet(progress) && examMissing(progress) ? "Pass the exam to qualify" : `${dawrah.minDays} of ${progress.totalDays} days required`;
  return (
    <div className="mt-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium text-foreground">
          Attendance: {progress.attendedDays} of {progress.totalDays} days
        </span>
        <span className={cn("font-semibold", progress.eligible && !locked ? "text-brand-green" : "text-muted-foreground")}>
          {locked
            ? "Certificates open after Day 3"
            : progress.eligible
              ? "Certificate requirement met"
              : missing}
        </span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-muted">
        <div
          className={cn("h-full transition-all", progress.eligible ? "bg-brand-green" : "bg-primary")}
          style={{ width: `${Math.min(100, progress.percentage)}%` }}
        />
      </div>
      <ul className="grid gap-2 sm:grid-cols-3">
        {progress.days.map((d) => (
          <li
            key={d.dayNumber}
            className={cn(
              "flex items-center gap-2 rounded-lg border px-3 py-2 text-sm",
              d.present ? "border-brand-green/30 bg-brand-green/5 text-foreground" : "text-muted-foreground",
            )}
          >
            <HugeiconsIcon
              icon={d.present ? CheckmarkCircle02Icon : Cancel01Icon}
              size={18}
              className={cn("shrink-0", d.present ? "text-brand-green" : "text-muted-foreground")}
            />
            <span>{d.title}</span>
          </li>
        ))}
      </ul>
      {progress.exam && <ExamStatusLine exam={progress.exam} />}
    </div>
  );
}

function ExamStatusLine({ exam }: { exam: ExamProgress }) {
  const passed = exam.status === "submitted" && exam.passed;
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm",
        passed ? "border-brand-green/30 bg-brand-green/5" : "text-muted-foreground",
      )}
    >
      <span className="flex items-center gap-2">
        <HugeiconsIcon icon={Task01Icon} size={18} className={cn("shrink-0", passed ? "text-brand-green" : "text-muted-foreground")} />
        <span className={cn(passed && "text-foreground")}>
          Dawrah exam:{" "}
          {exam.status === "submitted"
            ? `${exam.score ?? 0}/${exam.total ?? 0} (${exam.percent ?? 0}%) · ${exam.passPercent === 0 ? "done" : exam.passed ? "passed" : `pass mark ${exam.passPercent}%`}`
            : exam.status === "in_progress"
              ? "started, not submitted yet"
              : "not taken yet"}
        </span>
      </span>
      {exam.status !== "submitted" && (
        <Link href={dawrahExamPath} className="font-medium text-primary underline-offset-4 hover:underline">
          {exam.status === "in_progress" ? "Continue the exam" : "Take the exam"}
        </Link>
      )}
    </div>
  );
}
