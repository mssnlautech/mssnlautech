"use client";

import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Add01Icon,
  CheckmarkBadge01Icon,
  CheckmarkCircle02Icon,
  Delete02Icon,
  Download01Icon,
  Edit02Icon,
  Task01Icon,
  Upload01Icon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";
import { FormNotice, TextAreaField, TextField } from "@/components/auth/form-fields";
import { StatTile } from "@/components/portal/stat-tile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/api/client";
import { failureState, type FormState } from "@/lib/auth/form-state";
import { dawrahExamPath } from "@/lib/content/dawrah";
import { cn } from "@/lib/utils";

export type DawrahExamAdmin = {
  title: string;
  durationMinutes: number;
  passPercent: number;
  examCode: string | null;
  isOpen: boolean;
  answersReleased: boolean;
  requiredForCertificate: boolean;
  updatedAt: string;
};

export type DawrahExamQuestion = { id: string; position: number; prompt: string; options: string[]; correctIndex: number };

export type DawrahExamAttemptRow = {
  attendeeId: string;
  officialName: string;
  email: string;
  startedAt: string;
  deadlineAt: string;
  submittedAt: string | null;
  score: number | null;
  total: number | null;
  percent: number | null;
  passed: boolean | null;
};

export type DawrahExamAdminData = {
  exam: DawrahExamAdmin | null;
  questions: DawrahExamQuestion[];
  attempts: DawrahExamAttemptRow[];
  stats: { started: number; submitted: number; passed: number };
};

const LETTERS = "ABCDE";
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 5;

/** Opens in Excel or Google Sheets; the BOM keeps Arabic readable in Excel. */
const SAMPLE_CSV = [
  "Question,Option A,Option B,Option C,Option D,Answer",
  '"How many obligatory daily prayers are there?",3,4,5,6,C',
  '"Which surah is called Umm al-Kitab (the Mother of the Book)?",Al-Fatihah,Al-Baqarah,Al-Ikhlas,Yasin,A',
  '"ما معنى التوحيد؟",إفراد الله بالعبادة,الصلاة,الزكاة,الصيام,A',
].join("\r\n");
const SAMPLE_HREF = `data:text/csv;charset=utf-8,${encodeURIComponent(`﻿${SAMPLE_CSV}\r\n`)}`;

function formatWhen(iso: string) {
  return new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" }).format(
    new Date(iso),
  );
}

export function DawrahExamAdminClient({ initialData }: { initialData: DawrahExamAdminData }) {
  const [data, setData] = useState<DawrahExamAdminData>(initialData);
  const [refreshing, setRefreshing] = useState(false);

  async function refresh() {
    setRefreshing(true);
    const res = await apiRequest<DawrahExamAdminData>("/api/admin/dawrah/exam");
    setRefreshing(false);
    if (res.ok) setData(res.data);
  }

  const started = data.attempts.length > 0;

  return (
    <div className="space-y-10">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Questions" icon={Task01Icon} value={String(data.questions.length)} />
        <StatTile label="Started" icon={UserGroupIcon} value={String(data.stats.started)} />
        <StatTile label="Submitted" icon={CheckmarkCircle02Icon} value={String(data.stats.submitted)} />
        <StatTile
          label="Passed"
          icon={CheckmarkBadge01Icon}
          value={String(data.stats.passed)}
          detail={data.stats.submitted > 0 ? `${Math.round((data.stats.passed / data.stats.submitted) * 100)}% of submitted` : undefined}
        />
      </div>

      <ExamSettingsCard exam={data.exam} questionCount={data.questions.length} onSaved={refresh} />

      {data.exam ? (
        <>
          <section aria-labelledby="exam-questions-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="exam-questions-heading" className="font-heading text-xl font-semibold text-primary">
                Questions ({data.questions.length})
              </h2>
              <Button type="button" variant="outline" size="sm" onClick={() => void refresh()} disabled={refreshing}>
                {refreshing ? "Refreshing…" : "Refresh"}
              </Button>
            </div>
            {started && (
              <p className="rounded-lg bg-amber-100 p-3 text-sm text-amber-900">
                Students have started, so questions can no longer be added, removed or replaced. You can still fix a question&apos;s wording or
                its correct answer; scores are recalculated.
              </p>
            )}
            <div className={cn("grid gap-6", !started && "lg:grid-cols-2")}>
              {!started && <QuestionForm key="new" onSaved={refresh} />}
              <CsvQuestionsCard existing={data.questions.length} started={started} onImported={refresh} />
            </div>
            <QuestionList questions={data.questions} started={started} onChanged={refresh} />
          </section>

          <ResultsSection data={data} onChanged={refresh} />
        </>
      ) : (
        <p className="rounded-xl bg-brand-tint p-5 text-sm text-primary">Save the exam settings above to start adding questions.</p>
      )}
    </div>
  );
}

function ExamSettingsCard({ exam, questionCount, onSaved }: { exam: DawrahExamAdmin | null; questionCount: number; onSaved: () => Promise<void> }) {
  const [state, setState] = useState<FormState>({ status: "idle" });
  const [pending, setPending] = useState(false);
  const [required, setRequired] = useState(exam?.requiredForCertificate ?? true);

  async function patch(body: Record<string, unknown>, success: string) {
    setPending(true);
    setState({ status: "idle" });
    const res = await apiRequest<{ exam: DawrahExamAdmin }>("/api/admin/dawrah/exam", { method: "PATCH", body });
    setPending(false);
    if (!res.ok) {
      setState(failureState(res.error));
      return;
    }
    setState({ status: "success", message: success });
    await onSaved();
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const code = text("examCode").toUpperCase();
    void patch(
      {
        title: text("title"),
        durationMinutes: Number(text("durationMinutes")),
        passPercent: Number(text("passPercent")),
        examCode: code === "" ? null : code,
        requiredForCertificate: required,
      },
      exam ? "Settings saved." : "Exam created. Now add the questions.",
    );
  }

  function toggleOpen() {
    if (!exam) return;
    if (!exam.isOpen && !window.confirm("Open the exam? Attendees with the exam code can start it straight away.")) return;
    if (exam.isOpen && !window.confirm("Close the exam? Nobody new can start; students already writing can finish within their time.")) return;
    void patch({ isOpen: !exam.isOpen }, exam.isOpen ? "Exam closed." : "Exam opened.");
  }

  function toggleAnswers() {
    if (!exam) return;
    if (!exam.answersReleased && !window.confirm("Show the correct answers to students? Do this only after everyone has finished.")) return;
    void patch({ answersReleased: !exam.answersReleased }, exam.answersReleased ? "Correct answers hidden again." : "Correct answers are now shown to students.");
  }

  return (
    <section aria-labelledby="exam-settings-heading" className="space-y-5 rounded-xl bg-card p-6 ring-1 ring-foreground/10">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="exam-settings-heading" className="font-heading text-xl font-semibold text-primary">
            Exam settings
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Students start at{" "}
            <a href={dawrahExamPath} target="_blank" rel="noreferrer" className="font-medium text-primary underline-offset-4 hover:underline">
              mssnlautech.org{dawrahExamPath}
            </a>{" "}
            with their attendance Gmail and the exam code.
          </p>
        </div>
        {exam && (
          <div className="flex flex-wrap gap-2">
            <StatusPill on={exam.isOpen} onLabel="Open" offLabel="Closed" />
            <StatusPill on={exam.answersReleased} onLabel="Answers shown" offLabel="Answers hidden" />
          </div>
        )}
      </div>

      <form onSubmit={onSubmit} className="space-y-5">
        <FormNotice state={state} />
        <TextField name="title" label="Exam title" state={state} defaultValue={exam?.title ?? "Dawrah Exam"} maxLength={120} required />
        <div className="grid gap-5 sm:grid-cols-3">
          <TextField
            name="durationMinutes"
            label="Time limit (minutes)"
            type="number"
            inputMode="numeric"
            min={1}
            max={300}
            state={state}
            defaultValue={String(exam?.durationMinutes ?? 30)}
            required
          />
          <TextField
            name="passPercent"
            label="Pass mark (%)"
            type="number"
            inputMode="numeric"
            min={0}
            max={100}
            state={state}
            defaultValue={String(exam?.passPercent ?? 50)}
            required
          />
          <TextField
            name="examCode"
            label="Exam code"
            autoComplete="off"
            autoCapitalize="characters"
            maxLength={32}
            placeholder="e.g. DAWRAH-EXAM"
            state={state}
            defaultValue={exam?.examCode ?? ""}
            description="Letters, numbers and dashes. Announce it in the hall."
            className="font-mono uppercase tracking-wider"
          />
        </div>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" checked={required} onChange={(e) => setRequired(e.target.checked)} className="mt-0.5 size-4 accent-primary" />
          <span>
            <span className="font-medium">Passing is required for the certificate</span>
            <span className="block text-muted-foreground">Certificates go only to attendees with enough days who also pass.</span>
          </span>
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : exam ? "Save settings" : "Create exam"}
          </Button>
          {exam && (
            <>
              <Button type="button" variant={exam.isOpen ? "outline" : "default"} disabled={pending || (!exam.isOpen && questionCount === 0)} onClick={toggleOpen}>
                {exam.isOpen ? "Close exam" : "Open exam"}
              </Button>
              <Button type="button" variant="outline" disabled={pending} onClick={toggleAnswers}>
                {exam.answersReleased ? "Hide correct answers" : "Show correct answers to students"}
              </Button>
            </>
          )}
        </div>
        {exam && !exam.isOpen && questionCount === 0 && <p className="text-xs text-muted-foreground">Add questions before opening the exam.</p>}
      </form>
    </section>
  );
}

function StatusPill({ on, onLabel, offLabel }: { on: boolean; onLabel: string; offLabel: string }) {
  return (
    <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", on ? "bg-brand-green/15 text-brand-green" : "bg-muted text-muted-foreground")}>
      {on ? onLabel : offLabel}
    </span>
  );
}

/** Add a question, or edit one (`question` given). Options: 2 to 5, one marked correct. */
function QuestionForm({
  question,
  started = false,
  onSaved,
  onCancel,
}: {
  question?: DawrahExamQuestion;
  started?: boolean;
  onSaved: () => Promise<void>;
  onCancel?: () => void;
}) {
  const [prompt, setPrompt] = useState(question?.prompt ?? "");
  const [options, setOptions] = useState<string[]>(question?.options ?? ["", "", "", ""]);
  const [correct, setCorrect] = useState<number | null>(question?.correctIndex ?? null);
  const [state, setState] = useState<FormState>({ status: "idle" });
  const [pending, setPending] = useState(false);
  // Once students have started, the number of options is fixed (their saved answers point at them).
  const fixedCount = Boolean(question && started);

  function setOption(index: number, value: string) {
    setOptions((current) => current.map((o, i) => (i === index ? value : o)));
  }

  function removeOption(index: number) {
    setOptions((current) => current.filter((_, i) => i !== index));
    setCorrect((c) => (c === null ? null : c === index ? null : c > index ? c - 1 : c));
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = options.map((o) => o.trim());
    if (trimmed.some((o) => o === "")) {
      setState({ status: "error", message: "Fill in every option, or remove the empty ones." });
      return;
    }
    if (correct === null) {
      setState({ status: "error", message: "Mark the correct option." });
      return;
    }
    setPending(true);
    setState({ status: "idle" });
    const body = { prompt: prompt.trim(), options: trimmed, correctIndex: correct };
    const res = await apiRequest<{ question: DawrahExamQuestion; rescored?: number }>(
      question ? `/api/admin/dawrah/exam/questions/${question.id}` : "/api/admin/dawrah/exam/questions",
      { method: question ? "PATCH" : "POST", body },
    );
    setPending(false);
    if (!res.ok) {
      setState(failureState(res.error));
      return;
    }
    if (question) {
      const rescored = res.data.rescored ?? 0;
      setState({ status: "success", message: rescored > 0 ? `Saved. ${rescored} attempt(s) rescored.` : "Saved." });
    } else {
      setPrompt("");
      setOptions(["", "", "", ""]);
      setCorrect(null);
      setState({ status: "success", message: "Question added." });
    }
    await onSaved();
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className={cn("space-y-4 rounded-xl p-6", question ? "bg-brand-tint/50" : "bg-card ring-1 ring-foreground/10")}>
      {!question && (
        <div>
          <h3 className="font-heading text-lg font-semibold text-primary">Add a question</h3>
          <p className="mt-1 text-sm text-muted-foreground">Type the question, its options, and tick the correct one. Arabic is fine.</p>
        </div>
      )}
      <FormNotice state={state} />
      <TextAreaField
        name="prompt"
        label="Question"
        state={state}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        rows={3}
        maxLength={2000}
        dir="auto"
        required
      />
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Options (tick the correct one)</legend>
        {options.map((option, i) => (
          <div key={i} className="flex items-center gap-2">
            <label className="flex shrink-0 items-center gap-1.5 text-sm font-semibold text-muted-foreground">
              <input
                type="radio"
                name={`correct-${question?.id ?? "new"}`}
                checked={correct === i}
                onChange={() => setCorrect(i)}
                className="size-4 accent-primary"
                aria-label={`Option ${LETTERS[i]} is correct`}
              />
              {LETTERS[i]}
            </label>
            <Input
              value={option}
              onChange={(e) => setOption(i, e.target.value)}
              maxLength={500}
              dir="auto"
              aria-label={`Option ${LETTERS[i]}`}
              className={cn("h-10", correct === i && "border-brand-green ring-1 ring-brand-green/40")}
            />
            {!fixedCount && options.length > MIN_OPTIONS && (
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => removeOption(i)} aria-label={`Remove option ${LETTERS[i]}`}>
                <HugeiconsIcon icon={Delete02Icon} />
              </Button>
            )}
          </div>
        ))}
        {!fixedCount && options.length < MAX_OPTIONS && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setOptions((o) => [...o, ""])}>
            <HugeiconsIcon icon={Add01Icon} data-icon="inline-start" />
            Add option
          </Button>
        )}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending || !prompt.trim()}>
          {pending ? "Saving…" : question ? "Save question" : "Add question"}
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Close
          </Button>
        )}
      </div>
    </form>
  );
}

function CsvQuestionsCard({ existing, started, onImported }: { existing: number; started: boolean; onImported: () => Promise<void> }) {
  const [csvText, setCsvText] = useState("");
  const [state, setState] = useState<FormState>({ status: "idle" });
  const [pending, setPending] = useState(false);
  const [summary, setSummary] = useState<{ imported: number; skipped: Array<{ rowNumber: number; reason: string }> } | null>(null);

  async function onFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setCsvText(await file.text());
    setState({ status: "idle" });
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (existing > 0 && !window.confirm(`This replaces all ${existing} current question(s) with the ones in the file. Continue?`)) return;
    setPending(true);
    setState({ status: "idle" });
    setSummary(null);
    const res = await apiRequest<{ imported: number; skipped: Array<{ rowNumber: number; reason: string }> }>("/api/admin/dawrah/exam/questions", {
      method: "PUT",
      body: { csvText },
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
    <form onSubmit={(e) => void onSubmit(e)} className="space-y-4 rounded-xl bg-card p-6 ring-1 ring-foreground/10">
      <div>
        <h3 className="font-heading text-lg font-semibold text-primary">Upload questions from a spreadsheet</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          One question per row with the columns <span className="font-medium text-foreground">Question, Option A, Option B, Option C, Option D, Answer</span>.
          Option C to E are optional. Answer is the letter of the correct option (A to E). Save the sheet as CSV (UTF-8) before uploading.
        </p>
        <a href={SAMPLE_HREF} download="dawrah-exam-questions-template.csv" className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
          <HugeiconsIcon icon={Download01Icon} size={16} />
          Download the template
        </a>
      </div>

      {started ? (
        <p className="text-sm text-muted-foreground">Uploading is off because students have started the exam.</p>
      ) : (
        <>
          <FormNotice state={state} />
          <div className="space-y-2">
            <label htmlFor="exam-csv-file" className="text-sm font-medium">
              Choose CSV file
            </label>
            <input
              id="exam-csv-file"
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
            placeholder={"Question,Option A,Option B,Option C,Option D,Answer\nHow many obligatory daily prayers are there?,3,4,5,6,C"}
            rows={4}
            dir="auto"
            className="font-mono text-xs md:text-xs"
          />
          <Button type="submit" disabled={pending || !csvText.trim()}>
            <HugeiconsIcon icon={Upload01Icon} data-icon="inline-start" />
            {pending ? "Uploading…" : existing > 0 ? "Replace all questions" : "Upload questions"}
          </Button>
          {existing > 0 && <p className="text-xs text-muted-foreground">Uploading replaces all {existing} current question(s).</p>}
        </>
      )}

      {summary && (
        <div role="status" className="rounded-lg bg-brand-tint p-4 text-sm text-primary">
          <p className="font-semibold">
            {summary.imported > 0
              ? `${summary.imported} question(s) uploaded.`
              : "No usable rows were found, so your existing questions were left unchanged."}
          </p>
          {summary.skipped.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-xs text-destructive">
              {summary.skipped.slice(0, 8).map((s) => (
                <li key={s.rowNumber}>
                  Row {s.rowNumber}: {s.reason}
                </li>
              ))}
              {summary.skipped.length > 8 && <li>…and {summary.skipped.length - 8} more skipped row(s).</li>}
            </ul>
          )}
        </div>
      )}
    </form>
  );
}

function QuestionList({ questions, started, onChanged }: { questions: DawrahExamQuestion[]; started: boolean; onChanged: () => Promise<void> }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function remove(q: DawrahExamQuestion, index: number) {
    if (!window.confirm(`Delete question ${index + 1}?`)) return;
    setBusy(q.id);
    setError(null);
    const res = await apiRequest(`/api/admin/dawrah/exam/questions/${q.id}`, { method: "DELETE" });
    setBusy(null);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    await onChanged();
  }

  if (questions.length === 0) {
    return <p className="rounded-xl bg-muted/50 p-5 text-sm text-muted-foreground">No questions yet. Add them one at a time or upload a spreadsheet.</p>;
  }

  return (
    <div className="space-y-3">
      {error && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      <ol className="space-y-3">
        {questions.map((q, i) => (
          <li key={q.id} className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
            {editing === q.id ? (
              <QuestionForm
                key={q.id}
                question={q}
                started={started}
                onSaved={onChanged}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <p className="flex min-w-0 gap-3 font-medium">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-tint text-sm font-semibold text-primary">{i + 1}</span>
                    <span dir="auto" className="min-w-0 flex-1 whitespace-pre-line">
                      {q.prompt}
                    </span>
                  </p>
                  <div className="flex shrink-0 gap-1">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(q.id)}>
                      <HugeiconsIcon icon={Edit02Icon} data-icon="inline-start" />
                      Edit
                    </Button>
                    {!started && (
                      <Button type="button" variant="ghost" size="sm" disabled={busy === q.id} onClick={() => void remove(q, i)} className="text-destructive">
                        <HugeiconsIcon icon={Delete02Icon} data-icon="inline-start" />
                        Delete
                      </Button>
                    )}
                  </div>
                </div>
                <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                  {q.options.map((option, oi) => (
                    <li
                      key={oi}
                      className={cn(
                        "flex items-center gap-2 rounded-lg border px-3 py-2 text-sm",
                        oi === q.correctIndex ? "border-brand-green/40 bg-brand-green/5 font-medium" : "text-muted-foreground",
                      )}
                    >
                      <span className="w-4 shrink-0 font-semibold">{LETTERS[oi]}</span>
                      <span dir="auto" className="min-w-0 flex-1">
                        {option}
                      </span>
                      {oi === q.correctIndex && <HugeiconsIcon icon={CheckmarkCircle02Icon} size={16} className="shrink-0 text-brand-green" />}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

function ResultsSection({ data, onChanged }: { data: DawrahExamAdminData; onChanged: () => Promise<void> }) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const q = query.trim().toLowerCase();
  const rows = q ? data.attempts.filter((a) => a.officialName.toLowerCase().includes(q) || a.email.toLowerCase().includes(q)) : data.attempts;

  async function reset(a: DawrahExamAttemptRow) {
    if (!window.confirm(`Reset ${a.officialName}'s attempt? Their answers and score are deleted and they can take the exam again.`)) return;
    setBusy(a.attendeeId);
    setError(null);
    const res = await apiRequest(`/api/admin/dawrah/exam/attempts/${a.attendeeId}`, { method: "DELETE" });
    setBusy(null);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    await onChanged();
  }

  return (
    <section aria-labelledby="exam-results-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="exam-results-heading" className="font-heading text-xl font-semibold text-primary">
          Results
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name or Gmail…" className="h-9 w-56" />
          <a
            href="/api/admin/dawrah/exam/results.csv"
            download
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            <HugeiconsIcon icon={Download01Icon} size={16} />
            Export results CSV
          </a>
        </div>
      </div>
      {error && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      {data.attempts.length === 0 ? (
        <p className="rounded-xl bg-muted/50 p-5 text-sm text-muted-foreground">Nobody has started the exam yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Attendee</th>
                <th className="px-4 py-3 font-medium">Score</th>
                <th className="px-4 py-3 font-medium">Result</th>
                <th className="px-4 py-3 font-medium">Submitted</th>
                <th className="px-4 py-3 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((a) => (
                <tr key={a.attendeeId}>
                  <td className="px-4 py-3">
                    <p className="font-medium">{a.officialName}</p>
                    <p className="text-xs text-muted-foreground">{a.email}</p>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                    {a.score === null ? "—" : `${a.score}/${a.total} (${a.percent}%)`}
                  </td>
                  <td className="px-4 py-3">
                    {a.submittedAt === null ? (
                      <span className="text-muted-foreground">In progress</span>
                    ) : a.passed ? (
                      <span className="font-semibold text-brand-green">Passed</span>
                    ) : (
                      <span className="font-semibold text-destructive">Not passed</span>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{a.submittedAt ? formatWhen(a.submittedAt) : `Started ${formatWhen(a.startedAt)}`}</td>
                  <td className="px-4 py-3 text-right">
                    <Button type="button" variant="ghost" size="sm" disabled={busy === a.attendeeId} onClick={() => void reset(a)}>
                      Reset attempt
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="p-4 text-sm text-muted-foreground">No match for “{query}”.</p>}
        </div>
      )}
    </section>
  );
}
