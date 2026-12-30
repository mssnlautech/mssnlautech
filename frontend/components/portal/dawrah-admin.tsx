"use client";

import { useMemo, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Cancel01Icon,
  Certificate01Icon,
  CheckmarkBadge01Icon,
  CheckmarkCircle02Icon,
  Search01Icon,
  Upload01Icon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";
import { FormNotice, SelectField, TextAreaField, TextField } from "@/components/auth/form-fields";
import { StatTile } from "@/components/portal/stat-tile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/api/client";
import { failureState, type FormState } from "@/lib/auth/form-state";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export type DawrahDayOverview = {
  dayNumber: number;
  title: string;
  isOpen: boolean;
  checkInCode: string | null;
  presentCount: number;
};

export type DawrahAttendeeOverview = {
  id: string;
  officialName: string;
  email: string;
  phoneNumber: string | null;
  attendedDays: number;
  totalDays: number;
  percentage: number;
  thresholdPercent: number;
  eligible: boolean;
  days: Record<number, boolean>;
  certificate: {
    verificationCode: string;
    officialName: string;
    attendedDays: number;
    totalDays: number;
    issuedOn: string;
  } | null;
  updatedAt: string;
};

export type DawrahAdminOverview = {
  days: DawrahDayOverview[];
  stats: {
    totalAttendees: number;
    eligibleCount: number;
    certificatesIssued: number;
    totalDays: number;
    thresholdPercent: number;
    /** Sent by the backend since the 2-of-3-days rule; older backends omit it. */
    minDays?: number;
    /** False while certificates are hidden from attendees; older backends omit it (no hiding). */
    certificatesReleased?: boolean;
    certificatesReleasedAt?: string | null;
  };
  attendees: DawrahAttendeeOverview[];
};

type ImportSummary = {
  dayNumber: number;
  imported: number;
  alreadyPresent: number;
  newAttendees: number;
  duplicatesInFile: number;
  skipped: Array<{ rowNumber: number; reason: string }>;
  warnings: Array<{ rowNumber: number; reason: string }>;
};

export function DawrahAdminClient({ initialData }: { initialData: DawrahAdminOverview }) {
  const [data, setData] = useState<DawrahAdminOverview>(initialData);
  const [refreshing, setRefreshing] = useState(false);

  async function refresh() {
    setRefreshing(true);
    const res = await apiRequest<DawrahAdminOverview>("/api/admin/dawrah");
    setRefreshing(false);
    if (res.ok) setData(res.data);
  }

  return (
    <div className="space-y-10">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile label="Total attendees" icon={UserGroupIcon} value={String(data.stats.totalAttendees)} />
        <StatTile
          label={`Eligible (${data.stats.minDays ?? 2}+ days)`}
          icon={CheckmarkBadge01Icon}
          value={String(data.stats.eligibleCount)}
          detail={`${data.stats.totalAttendees > 0 ? Math.round((data.stats.eligibleCount / data.stats.totalAttendees) * 100) : 0}% of attendees`}
        />
        <StatTile label="Certificates issued" icon={Certificate01Icon} value={String(data.stats.certificatesIssued)} />
      </div>

      <CertificateReleaseCard
        released={data.stats.certificatesReleased ?? true}
        releasedAt={data.stats.certificatesReleasedAt ?? null}
        issued={data.stats.certificatesIssued}
        onChanged={refresh}
      />

      <section aria-labelledby="dawrah-days-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="dawrah-days-heading" className="font-heading text-xl font-semibold text-primary">
            Daily check-in windows & codes
          </h2>
          <Button type="button" variant="outline" size="sm" onClick={() => void refresh()} disabled={refreshing}>
            {refreshing ? "Refreshing…" : "Refresh data"}
          </Button>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {data.days.map((day) => (
            <DayControlCard key={day.dayNumber} day={day} onUpdated={refresh} />
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <CsvImportCard days={data.days} onImported={refresh} />
        <ManualMarkCard days={data.days} onMarked={refresh} />
      </div>

      <AttendeesTable attendees={data.attendees} days={data.days} minDays={data.stats.minDays ?? 2} onToggled={refresh} />
    </div>
  );
}

/** Certificates stay hidden from attendees until organisers release them after the last day. */
function CertificateReleaseCard({
  released,
  releasedAt,
  issued,
  onChanged,
}: {
  released: boolean;
  releasedAt: string | null;
  issued: number;
  onChanged: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function setReleased(next: boolean) {
    const question = next
      ? `Release certificates now? The ${issued} attendee(s) who qualify will be able to view, print and verify theirs.`
      : "Hide certificates again? Attendees won't see them, and their codes won't verify, until you release them.";
    if (!window.confirm(question)) return;
    setSaving(true);
    setError(null);
    const res = await apiRequest("/api/admin/dawrah/certificates/release", { method: "PUT", body: { released: next } });
    setSaving(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    await onChanged();
  }

  return (
    <section
      aria-labelledby="dawrah-release-heading"
      className={cn(
        "flex flex-wrap items-center justify-between gap-4 rounded-xl p-5 ring-1",
        released ? "bg-brand-green/5 ring-brand-green/30" : "bg-brand-tint ring-foreground/10",
      )}
    >
      <div className="max-w-2xl">
        <h2 id="dawrah-release-heading" className="font-heading text-lg font-semibold text-primary">
          {released ? "Certificates are released" : "Certificates are hidden from attendees"}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {released
            ? `Attendees who qualify can view, print and verify their certificates${releasedAt ? ` (released ${formatDate(releasedAt)})` : ""}.`
            : "They are issued as attendance comes in, but nobody can view, print or verify one yet. Release them after Day 3 ends."}
        </p>
        {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
      </div>
      <Button type="button" variant={released ? "outline" : "default"} disabled={saving} onClick={() => void setReleased(!released)}>
        {saving ? "Saving…" : released ? "Hide certificates" : "Release certificates"}
      </Button>
    </section>
  );
}

function DayControlCard({ day, onUpdated }: { day: DawrahDayOverview; onUpdated: () => Promise<void> }) {
  const [code, setCode] = useState(day.checkInCode ?? "");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save(nextOpen: boolean) {
    setSaving(true);
    setNotice(null);
    setError(null);
    const trimmed = code.trim().toUpperCase();
    const res = await apiRequest(`/api/admin/dawrah/days/${day.dayNumber}`, {
      method: "PATCH",
      body: {
        isOpen: nextOpen,
        checkInCode: trimmed === "" ? null : trimmed,
      },
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error.fieldErrors?.checkInCode?.[0] ?? res.error.message);
      return;
    }
    setNotice(nextOpen ? "Check-in opened" : "Saved");
    await onUpdated();
  }

  return (
    <div className="space-y-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-heading text-lg font-semibold text-primary">{day.title}</h3>
          <p className="text-sm text-muted-foreground">{day.presentCount} checked in</p>
        </div>
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-xs font-semibold",
            day.isOpen ? "bg-brand-green/15 text-brand-green" : "bg-muted text-muted-foreground",
          )}
        >
          {day.isOpen ? "Open" : "Closed"}
        </span>
      </div>

      <div className="space-y-1.5">
        <label htmlFor={`day-code-${day.dayNumber}`} className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Venue check-in code
        </label>
        <Input
          id={`day-code-${day.dayNumber}`}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder={`e.g. DAWRAH-D${day.dayNumber}`}
          maxLength={32}
          className="h-10 font-mono uppercase tracking-wider"
        />
      </div>

      {error && <p className="text-xs text-destructive">{error}</p>}
      {notice && !error && <p className="text-xs text-brand-green">{notice}</p>}

      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={saving} onClick={() => void save(true)}>
          {day.isOpen ? "Update code" : "Save & open"}
        </Button>
        {day.isOpen && (
          <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => void save(false)}>
            Close check-in
          </Button>
        )}
      </div>
    </div>
  );
}

function CsvImportCard({ days, onImported }: { days: DawrahDayOverview[]; onImported: () => Promise<void> }) {
  const [dayNumber, setDayNumber] = useState("1");
  const [csvText, setCsvText] = useState("");
  const [state, setState] = useState<FormState>({ status: "idle" });
  const [pending, setPending] = useState(false);
  const [summary, setSummary] = useState<ImportSummary | null>(null);

  async function onFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    setState({ status: "idle" });
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setState({ status: "idle" });
    setSummary(null);

    const res = await apiRequest<ImportSummary>("/api/admin/dawrah/import", {
      method: "POST",
      body: { dayNumber: Number(dayNumber), csvText },
    });
    setPending(false);

    if (!res.ok) {
      setState(failureState(res.error));
      return;
    }

    setSummary(res.data);
    setCsvText("");
    await onImported();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-xl bg-card p-6 ring-1 ring-foreground/10">
      <div>
        <h2 className="font-heading text-xl font-semibold text-primary">Transfer / import CSV attendance</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Upload or paste a CSV exported from yesterday&apos;s form. Email is used to merge attendees across days, so keep it consistent. Rows need an official name and an email value; phone is optional, and invalid phone numbers are imported as blank.
        </p>
      </div>

      <FormNotice state={state} />

      <SelectField
        name="importDay"
        label="Assign imported rows to"
        state={state}
        value={dayNumber}
        onChange={(e) => setDayNumber(e.target.value)}
        options={days.map((d) => ({ value: String(d.dayNumber), label: d.title }))}
      />

      <div className="space-y-2">
        <label htmlFor="dawrah-csv-file" className="text-sm font-medium">
          Choose CSV file
        </label>
        <input
          id="dawrah-csv-file"
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => void onFileChange(e)}
          className="w-full rounded-lg border border-input bg-card text-sm file:mr-4 file:h-10 file:cursor-pointer file:border-0 file:bg-brand-tint file:px-4 file:font-medium file:text-primary"
        />
      </div>

      <TextAreaField
        name="csvText"
        label="Or paste CSV content"
        state={state}
        value={csvText}
        onChange={(e) => setCsvText(e.target.value)}
        placeholder={"Official Name,Gmail,Phone Number\nAisha Bello,aisha@gmail.com,08012345678"}
        rows={4}
        className="font-mono text-xs md:text-xs"
      />

      <Button type="submit" disabled={pending || !csvText.trim()}>
        <HugeiconsIcon icon={Upload01Icon} data-icon="inline-start" />
        {pending ? "Importing…" : "Import attendance"}
      </Button>

      {summary && (
        <div role="status" className="rounded-lg bg-brand-tint p-4 text-sm text-primary">
          <p className="font-semibold">
            Day {summary.dayNumber} import complete: {summary.imported} marked present ({summary.newAttendees} new, {summary.alreadyPresent} already present).
          </p>
          {summary.duplicatesInFile > 0 && <p className="mt-1 text-muted-foreground">{summary.duplicatesInFile} duplicate email(s) merged.</p>}
          {summary.warnings.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-xs text-muted-foreground">
              {summary.warnings.slice(0, 5).map((warning) => (
                <li key={warning.rowNumber}>Row {warning.rowNumber}: {warning.reason}</li>
              ))}
              {summary.warnings.length > 5 && <li>…and {summary.warnings.length - 5} more row(s) imported without a phone number.</li>}
            </ul>
          )}
          {summary.skipped.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-xs text-destructive">
              {summary.skipped.slice(0, 5).map((s) => (
                <li key={s.rowNumber}>
                  Row {s.rowNumber}: {s.reason}
                </li>
              ))}
              {summary.skipped.length > 5 && <li>…and {summary.skipped.length - 5} more skipped row(s).</li>}
            </ul>
          )}
        </div>
      )}
    </form>
  );
}

function ManualMarkCard({ days, onMarked }: { days: DawrahDayOverview[]; onMarked: () => Promise<void> }) {
  const [state, setState] = useState<FormState>({ status: "idle" });
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    const text = (name: string) => String(form.get(name) ?? "").trim();

    setPending(true);
    setState({ status: "idle" });
    const res = await apiRequest<{ attendedDays: number }>("/api/admin/dawrah/attendance", {
      method: "POST",
      body: {
        dayNumber: Number(form.get("dayNumber")),
        officialName: text("officialName"),
        email: text("email"),
        phoneNumber: text("phoneNumber"),
        present: true,
      },
    });
    setPending(false);

    if (!res.ok) {
      setState(failureState(res.error));
      return;
    }

    setState({ status: "success", message: `Attendance recorded (${res.data.attendedDays} day(s) total).` });
    formEl.reset();
    await onMarked();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-xl bg-card p-6 ring-1 ring-foreground/10">
      <div>
        <h2 className="font-heading text-xl font-semibold text-primary">Manual check-in</h2>
        <p className="mt-1 text-sm text-muted-foreground">Record an attendee manually for any day (even when public check-in is closed).</p>
      </div>

      <FormNotice state={state} />

      <SelectField
        name="dayNumber"
        label="Day"
        state={state}
        defaultValue="2"
        options={days.map((d) => ({ value: String(d.dayNumber), label: d.title }))}
        required
      />
      <TextField name="officialName" label="Official name" state={state} maxLength={120} required />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="email" label="Gmail address" type="email" state={state} maxLength={254} required />
        <TextField name="phoneNumber" label="Phone number" type="tel" state={state} maxLength={24} required />
      </div>

      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Mark present"}
      </Button>
    </form>
  );
}

function AttendeesTable({
  attendees,
  days,
  minDays,
  onToggled,
}: {
  attendees: DawrahAttendeeOverview[];
  days: DawrahDayOverview[];
  minDays: number;
  onToggled: () => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "eligible" | "incomplete">("all");
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return attendees.filter((a) => {
      if (filter === "eligible" && !a.eligible) return false;
      if (filter === "incomplete" && a.eligible) return false;
      if (!q) return true;
      return (
        a.officialName.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        (a.phoneNumber?.toLowerCase().includes(q) ?? false) ||
        (a.certificate?.verificationCode.toLowerCase().includes(q) ?? false)
      );
    });
  }, [attendees, filter, query]);

  async function toggleDay(attendee: DawrahAttendeeOverview, dayNumber: number) {
    const key = `${attendee.id}:${dayNumber}`;
    setBusyKey(key);
    const nextPresent = !attendee.days[dayNumber];
    await apiRequest("/api/admin/dawrah/attendance", {
      method: "POST",
      body: {
        dayNumber,
        officialName: attendee.officialName,
        email: attendee.email,
        phoneNumber: attendee.phoneNumber,
        present: nextPresent,
      },
    });
    await onToggled();
    setBusyKey(null);
  }

  return (
    <section aria-labelledby="dawrah-attendees-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="dawrah-attendees-heading" className="font-heading text-xl font-semibold text-primary">
          Attendees <span className="font-sans text-sm font-medium text-muted-foreground">{filtered.length}</span>
        </h2>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <HugeiconsIcon icon={Search01Icon} size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, Gmail, phone…"
              className="h-9 w-64 pl-9"
            />
          </div>

          <div className="inline-flex rounded-lg bg-brand-tint p-0.5 text-xs font-medium">
            {(
              [
                ["all", "All"],
                ["eligible", `Eligible (${minDays}+ days)`],
                ["incomplete", minDays === 1 ? "No days attended" : `Below ${minDays} days`],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setFilter(value)}
                className={cn(
                  "rounded-md px-3 py-1.5 transition",
                  filter === value ? "bg-primary text-primary-foreground" : "text-primary hover:bg-white/60",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">No matching attendees yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-brand-tint text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium whitespace-nowrap">Official Name</th>
                <th scope="col" className="px-4 py-3 font-medium whitespace-nowrap">Gmail</th>
                <th scope="col" className="px-4 py-3 font-medium whitespace-nowrap">Phone</th>
                {days.map((d) => (
                  <th key={d.dayNumber} scope="col" className="px-3 py-3 text-center font-medium whitespace-nowrap">
                    {d.title}
                  </th>
                ))}
                <th scope="col" className="px-4 py-3 font-medium whitespace-nowrap">Attendance</th>
                <th scope="col" className="px-4 py-3 font-medium whitespace-nowrap">Certificate</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => (
                <tr key={a.id} className="border-t">
                  <td className="px-4 py-3 font-medium">{a.officialName}</td>
                  <td className="px-4 py-3">{a.email}</td>
                  <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">{a.phoneNumber ?? "—"}</td>
                  {days.map((d) => {
                    const present = Boolean(a.days[d.dayNumber]);
                    const key = `${a.id}:${d.dayNumber}`;
                    return (
                      <td key={d.dayNumber} className="px-3 py-3 text-center">
                        <button
                          type="button"
                          disabled={busyKey === key}
                          onClick={() => void toggleDay(a, d.dayNumber)}
                          aria-label={`${present ? "Unmark" : "Mark"} ${a.officialName} for ${d.title}`}
                          className={cn(
                            "inline-flex size-8 items-center justify-center rounded-lg border transition",
                            present
                              ? "border-brand-green/40 bg-brand-green/10 text-brand-green hover:bg-brand-green/20"
                              : "border-input text-muted-foreground hover:bg-muted",
                          )}
                        >
                          <HugeiconsIcon icon={present ? CheckmarkCircle02Icon : Cancel01Icon} size={16} />
                        </button>
                      </td>
                    );
                  })}
                  <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                    <span className={cn("font-medium", a.eligible ? "text-brand-green" : "text-foreground")}>
                      {a.attendedDays}/{a.totalDays} days
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {a.certificate ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-green/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-brand-green">
                        <HugeiconsIcon icon={Certificate01Icon} size={14} />
                        {a.certificate.verificationCode}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">Locked</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
