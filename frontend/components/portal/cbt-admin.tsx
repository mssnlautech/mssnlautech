"use client";

import { useId, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, ArrowLeft01Icon, CheckmarkCircle02Icon, Delete02Icon, Edit02Icon, Upload01Icon } from "@hugeicons/core-free-icons";
import { FormNotice, SelectField, TextAreaField, TextField } from "@/components/auth/form-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest } from "@/lib/api/client";
import { failureState, type FormState } from "@/lib/auth/form-state";
import {
  KIND_LABELS,
  LIMITS,
  STATUS_LABELS,
  SUBMIT_REASONS,
  changedSettings,
  fromLagosInput,
  optionLetter,
  parsePastedQuestions,
  scoreText,
  suggestSlug,
  testStatus,
  toLagosInput,
  toQuestionInput,
  type AdminAttempt,
  type AdminQuestion,
  type AdminTest,
  type QuestionInput,
  type TestSettings,
  type TestStatus,
} from "@/lib/cbt/admin";
import type { CbtKind } from "@/lib/cbt/types";
import { formatEventWhen } from "@/lib/format";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

type Detail = { test: AdminTest; questions: AdminQuestion[] };
type Opened = Detail & { attempts: AdminAttempt[] };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const testTitle = (t: Pick<AdminTest, "courseCode" | "title">) => (t.courseCode ? `${t.courseCode} ${t.title}` : t.title);

/**
 * The CBT staff screen: every test the caller manages, a form for a new one, and each test's
 * settings, question bank and results. The backend checks the role on every call (CBT_STAFF_ROLES
 * and CBT_MANAGERS in backend/src/domain/cbt.ts) and keeps the answer keys to these routes.
 */
export function CbtAdmin({
  initialTests,
  kinds,
  serverNow,
  memberPortal,
}: {
  initialTests: AdminTest[];
  /** The kinds of test this person may create. */
  kinds: CbtKind[];
  serverNow: string;
  /** Whether members can reach /portal/cbt on this site yet. */
  memberPortal: boolean;
}) {
  const now = useNow() ?? new Date(serverNow);
  const [tests, setTests] = useState(initialTests);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string>();

  async function open(slug: string) {
    setOpening(slug);
    setError(undefined);
    const [detail, attempts] = await Promise.all([
      apiRequest<Detail>(`/api/admin/cbt/tests/${slug}`),
      apiRequest<{ attempts: AdminAttempt[] }>(`/api/admin/cbt/tests/${slug}/attempts`),
    ]);
    setOpening(null);
    if (!detail.ok) return setError(detail.error.message);
    if (!attempts.ok) return setError(attempts.error.message);
    setOpened({ ...detail.data, attempts: attempts.data.attempts });
    setCreating(false);
    window.scrollTo({ top: 0 });
  }

  async function backToList() {
    setOpened(null);
    const res = await apiRequest<{ tests: AdminTest[] }>("/api/admin/cbt/tests");
    if (res.ok) setTests(res.data.tests);
  }

  if (opened) {
    return <TestEditor key={opened.test.id} initial={opened} now={now} memberPortal={memberPortal} onBack={() => void backToList()} />;
  }

  return (
    <div className="space-y-6">
      {!memberPortal && (
        <p className="rounded-xl bg-amber-100 p-4 text-sm text-amber-900">
          The member portal isn&apos;t open on the site yet. You can set tests now; members see the published ones at /portal/cbt once it
          opens.
        </p>
      )}

      {creating ? (
        <CreateTestForm kinds={kinds} onCreated={(slug) => void open(slug)} onCancel={() => setCreating(false)} />
      ) : (
        kinds.length > 0 && (
          <Button type="button" size="lg" className="h-10 px-4" onClick={() => setCreating(true)}>
            <HugeiconsIcon icon={Add01Icon} data-icon="inline-start" />
            New test
          </Button>
        )
      )}

      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
          {error}
        </p>
      )}

      <section aria-labelledby="cbt-tests-heading">
        <h2 id="cbt-tests-heading" className="mb-3 font-heading text-xl font-semibold text-primary">
          Tests ({tests.length})
        </h2>
        {tests.length === 0 ? (
          <p className="rounded-xl bg-muted/50 p-5 text-sm text-muted-foreground">No tests yet. Create one, add its questions, then publish it.</p>
        ) : (
          <ul className="divide-y divide-foreground/10 rounded-xl bg-card ring-1 ring-foreground/10">
            {tests.map((t) => (
              <li key={t.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill status={testStatus(t, now)} />
                    <Badge variant="secondary">{KIND_LABELS[t.kind]}</Badge>
                  </div>
                  <p className="mt-2 font-medium text-primary">{testTitle(t)}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {plural(t.bankSize, "question")} in the bank · {t.questionCount} per attempt · {t.durationMinutes} min · {plural(t.attempts, "attempt")}
                  </p>
                  <p className="text-sm text-muted-foreground">{scheduleText(t)}</p>
                </div>
                <Button type="button" variant="outline" disabled={opening !== null} onClick={() => void open(t.id)} className="shrink-0">
                  {opening === t.id ? "Opening…" : "Open"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function scheduleText(t: Pick<AdminTest, "opensAt" | "closesAt">) {
  const opens = t.opensAt ? `Opens ${formatEventWhen(t.opensAt)}` : "Practice: open any time";
  return t.closesAt ? `${opens} · Closes ${formatEventWhen(t.closesAt)}` : opens;
}

const STATUS_STYLES: Record<TestStatus, string> = {
  draft: "bg-muted text-muted-foreground",
  scheduled: "bg-amber-100 text-amber-900",
  open: "bg-brand-green/15 text-brand-green",
  closed: "bg-foreground/10 text-foreground",
};

function StatusPill({ status }: { status: TestStatus }) {
  return <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", STATUS_STYLES[status])}>{STATUS_LABELS[status]}</span>;
}

/** The settings both forms share, read from the form's fields. */
function readSettings(form: FormData): TestSettings {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const code = text("courseCode");
  return {
    title: text("title"),
    courseCode: code === "" ? null : code,
    description: text("description"),
    opensAt: fromLagosInput(text("opensAt")),
    closesAt: fromLagosInput(text("closesAt")),
    durationMinutes: Number(text("durationMinutes")),
    questionCount: Number(text("questionCount")),
    singleAttempt: form.get("singleAttempt") === "on",
  };
}

/** Time limit, questions per attempt, opening and closing times, one attempt or many. */
function TimingFields({ state, test }: { state: FormState; test?: AdminTest }) {
  return (
    <>
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          name="durationMinutes"
          label="Time limit (minutes)"
          type="number"
          inputMode="numeric"
          min={1}
          max={LIMITS.durationMinutes}
          state={state}
          defaultValue={String(test?.durationMinutes ?? 30)}
          required
        />
        <TextField
          name="questionCount"
          label="Questions per attempt"
          type="number"
          inputMode="numeric"
          min={1}
          max={LIMITS.questionCount}
          state={state}
          defaultValue={String(test?.questionCount ?? 20)}
          description="Drawn at random from the bank each time."
          required
        />
        <TextField
          name="opensAt"
          label="Opens (Lagos time)"
          type="datetime-local"
          state={state}
          defaultValue={toLagosInput(test?.opensAt ?? null)}
          description="Leave empty for a practice test that is open any time."
        />
        <TextField
          name="closesAt"
          label="Closes (Lagos time)"
          type="datetime-local"
          state={state}
          defaultValue={toLagosInput(test?.closesAt ?? null)}
          description="Leave empty to keep it open."
        />
      </div>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="singleAttempt" defaultChecked={test?.singleAttempt ?? false} className="mt-0.5 size-4 accent-primary" />
        <span>
          <span className="font-medium">One attempt per member</span>
          <span className="block text-muted-foreground">With a closing time, members see the answers only after it closes.</span>
        </span>
      </label>
    </>
  );
}

function CreateTestForm({ kinds, onCreated, onCancel }: { kinds: CbtKind[]; onCreated: (slug: string) => void; onCancel: () => void }) {
  const [state, setState] = useState<FormState>({ status: "idle" });
  const [pending, setPending] = useState(false);
  const [title, setTitle] = useState("");
  const [courseCode, setCourseCode] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const shownSlug = slugEdited ? slug : suggestSlug(courseCode, title);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = { slug: shownSlug, kind: String(form.get("kind") ?? kinds[0]), ...readSettings(form) };
    setPending(true);
    setState({ status: "idle" });
    const res = await apiRequest<{ test: AdminTest }>("/api/admin/cbt/tests", { method: "POST", body });
    setPending(false);
    if (!res.ok) return setState(failureState(res.error));
    onCreated(res.data.test.id);
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="space-y-5 rounded-xl bg-card p-6 ring-1 ring-foreground/10">
      <div>
        <h2 className="font-heading text-xl font-semibold text-primary">New test</h2>
        <p className="mt-1 text-sm text-muted-foreground">It starts as a draft that only organizers can see. Add the questions next, then publish it.</p>
      </div>
      <FormNotice state={state} />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField name="title" label="Title" state={state} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={LIMITS.title} placeholder="e.g. Mock CBT" required />
        <TextField
          name="courseCode"
          label="Course code (optional)"
          state={state}
          value={courseCode}
          onChange={(e) => setCourseCode(e.target.value)}
          maxLength={10}
          placeholder="e.g. MTH101"
          autoCapitalize="characters"
        />
        {kinds.length > 1 ? (
          <SelectField name="kind" label="Kind" state={state} options={kinds.map((k) => ({ value: k, label: KIND_LABELS[k] }))} defaultValue={kinds[0]} required />
        ) : (
          <input type="hidden" name="kind" value={kinds[0]} />
        )}
        <TextField
          name="slug"
          label="Web address"
          state={state}
          value={shownSlug}
          onChange={(e) => {
            setSlugEdited(true);
            setSlug(e.target.value.toLowerCase());
          }}
          maxLength={LIMITS.slug}
          pattern="[a-z0-9]+(-[a-z0-9]+)*"
          description={`Members open it at /portal/cbt/${shownSlug || "…"}. Lower-case letters, numbers and hyphens; it can't change later.`}
          className="font-mono"
          required
        />
      </div>
      <TextAreaField name="description" label="Description" state={state} rows={2} maxLength={LIMITS.description} placeholder="e.g. Timed mock for the first-semester exam." required />
      <TimingFields state={state} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Creating…" : "Create test"}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function TestEditor({ initial, now, memberPortal, onBack }: { initial: Opened; now: Date; memberPortal: boolean; onBack: () => void }) {
  const [test, setTest] = useState(initial.test);
  const [questions, setQuestions] = useState(initial.questions);
  const [loadError, setLoadError] = useState<string>();

  async function reload() {
    const res = await apiRequest<Detail>(`/api/admin/cbt/tests/${test.id}`);
    if (!res.ok) return setLoadError(res.error.message);
    setLoadError(undefined);
    setTest(res.data.test);
    setQuestions(res.data.questions);
  }

  const subjects = [...new Set(questions.map((q) => q.subject))];

  return (
    <div className="space-y-10">
      <div className="space-y-3">
        <Button type="button" variant="ghost" onClick={onBack} className="-ml-2">
          <HugeiconsIcon icon={ArrowLeft01Icon} data-icon="inline-start" />
          All tests
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill status={testStatus(test, now)} />
          <Badge variant="secondary">{KIND_LABELS[test.kind]}</Badge>
        </div>
        <h2 className="font-heading text-2xl font-semibold text-primary">{testTitle(test)}</h2>
        <p className="text-sm text-muted-foreground">
          {memberPortal ? (
            <a href={`/portal/cbt/${test.id}`} target="_blank" rel="noreferrer" className="font-medium text-primary underline-offset-4 hover:underline">
              /portal/cbt/{test.id}
            </a>
          ) : (
            <span className="font-mono">/portal/cbt/{test.id}</span>
          )}{" "}
          · {scheduleText(test)}
        </p>
      </div>

      {loadError && (
        <p role="alert" className="rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
          {loadError}
        </p>
      )}

      <PublishCard test={test} onChanged={setTest} />
      <SettingsForm test={test} onSaved={setTest} />

      <section aria-labelledby="cbt-questions-heading" className="space-y-4">
        <div>
          <h2 id="cbt-questions-heading" className="font-heading text-xl font-semibold text-primary">
            Questions ({questions.length})
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Each attempt draws {plural(test.questionCount, "question")} at random from these and shuffles the options. Correct answers stay with
            the organizers; members see them in the review after they submit.
          </p>
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <QuestionForm key="new" slug={test.id} subjects={subjects} onSaved={reload} />
          <PasteQuestions slug={test.id} defaultSubject={subjects.at(-1) ?? ""} onAdded={reload} />
        </div>
        <QuestionList slug={test.id} questions={questions} subjects={subjects} onChanged={reload} />
      </section>

      <Results slug={test.id} initial={initial.attempts} />
    </div>
  );
}

function PublishCard({ test, onChanged }: { test: AdminTest; onChanged: (test: AdminTest) => void }) {
  const [state, setState] = useState<FormState>({ status: "idle" });
  const [pending, setPending] = useState(false);
  const short = test.questionCount - test.bankSize;

  async function toggle() {
    const message = test.isPublished
      ? "Unpublish this test? Members won't see it or be able to start it. Scores so far are kept."
      : "Publish this test? Verified members will see it under CBT tests.";
    if (!window.confirm(message)) return;
    setPending(true);
    setState({ status: "idle" });
    const res = await apiRequest<{ test: AdminTest }>(`/api/admin/cbt/tests/${test.id}`, { method: "PATCH", body: { isPublished: !test.isPublished } });
    setPending(false);
    if (!res.ok) return setState(failureState(res.error));
    onChanged(res.data.test);
    setState({ status: "success", message: res.data.test.isPublished ? "Published. Members can see it now." : "Unpublished. Only organizers can see it." });
  }

  return (
    <section className="space-y-3 rounded-xl bg-brand-tint p-5">
      <FormNotice state={state} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-primary">
          {test.isPublished ? (
            <>
              <strong className="font-semibold">Published.</strong> Verified members can see it.
            </>
          ) : (
            <>
              <strong className="font-semibold">Draft.</strong> Only organizers can see it.
            </>
          )}
        </p>
        <Button type="button" variant={test.isPublished ? "outline" : "default"} disabled={pending || (!test.isPublished && short > 0)} onClick={() => void toggle()}>
          {pending ? "Saving…" : test.isPublished ? "Unpublish" : "Publish"}
        </Button>
      </div>
      {!test.isPublished && short > 0 && (
        <p className="text-sm text-muted-foreground">
          Add {plural(short, "more question")} to publish: each attempt draws {test.questionCount} and the bank has {test.bankSize}.
        </p>
      )}
    </section>
  );
}

function SettingsForm({ test, onSaved }: { test: AdminTest; onSaved: (test: AdminTest) => void }) {
  const [state, setState] = useState<FormState>({ status: "idle" });
  const [pending, setPending] = useState(false);
  // The fields are uncontrolled: they start from the test as first opened and keep what was typed.
  const [initial] = useState(test);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const changes = changedSettings(test, readSettings(new FormData(event.currentTarget)));
    if (Object.keys(changes).length === 0) return setState({ status: "success", message: "Nothing has changed." });
    setPending(true);
    setState({ status: "idle" });
    const res = await apiRequest<{ test: AdminTest }>(`/api/admin/cbt/tests/${test.id}`, { method: "PATCH", body: changes });
    setPending(false);
    if (!res.ok) return setState(failureState(res.error));
    onSaved(res.data.test);
    setState({ status: "success", message: "Settings saved." });
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="space-y-5 rounded-xl bg-card p-6 ring-1 ring-foreground/10">
      <h2 className="font-heading text-xl font-semibold text-primary">Settings</h2>
      <FormNotice state={state} />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField name="title" label="Title" state={state} defaultValue={initial.title} maxLength={LIMITS.title} required />
        <TextField name="courseCode" label="Course code (optional)" state={state} defaultValue={initial.courseCode ?? ""} maxLength={10} autoCapitalize="characters" />
      </div>
      <TextAreaField name="description" label="Description" state={state} defaultValue={initial.description} rows={2} maxLength={LIMITS.description} required />
      <TimingFields state={state} test={initial} />
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save settings"}
      </Button>
    </form>
  );
}

/** Field errors for one question, whether the call was POST (questions.0.prompt) or PUT (prompt). */
function questionErrors(state: FormState, field: string) {
  const out = Object.entries(state.fieldErrors ?? {})
    .filter(([path]) => path.replace(/^questions\.\d+\./, "").split(".")[0] === field)
    .flatMap(([, messages]) => messages ?? []);
  return out.length > 0 ? out.map((message) => ({ message })) : undefined;
}

/** Add a question, or edit one (`question` given). Multiple choice (2 to 8 options) or short answer. */
function QuestionForm({
  slug,
  question,
  subjects,
  onSaved,
  onCancel,
}: {
  slug: string;
  question?: AdminQuestion;
  subjects: string[];
  onSaved: () => Promise<void>;
  onCancel?: () => void;
}) {
  const id = useId();
  const initial = question ? toQuestionInput(question) : null;
  const [type, setType] = useState<QuestionInput["type"]>(initial?.type ?? "mcq");
  const [subject, setSubject] = useState(initial?.subject ?? subjects.at(-1) ?? "");
  const [prompt, setPrompt] = useState(initial?.prompt ?? "");
  const [options, setOptions] = useState<string[]>(initial?.type === "mcq" ? initial.options : ["", "", "", ""]);
  const [correct, setCorrect] = useState<number | null>(initial?.type === "mcq" ? initial.correct : null);
  const [accepted, setAccepted] = useState(initial?.type === "short" ? initial.accepted.join("\n") : "");
  const [explanation, setExplanation] = useState(initial?.explanation ?? "");
  const [state, setState] = useState<FormState>({ status: "idle" });
  const [pending, setPending] = useState(false);

  function removeOption(index: number) {
    setOptions((current) => current.filter((_, i) => i !== index));
    setCorrect((c) => (c === null ? null : c === index ? null : c > index ? c - 1 : c));
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const base = { subject: subject.trim(), prompt: prompt.trim(), explanation: explanation.trim() };
    let input: QuestionInput;
    if (type === "mcq") {
      const trimmed = options.map((o) => o.trim());
      if (trimmed.some((o) => o === "")) return setState({ status: "error", message: "Fill in every option, or remove the empty ones." });
      if (correct === null) return setState({ status: "error", message: "Mark the correct option." });
      input = { type, ...base, options: trimmed, correct };
    } else {
      const list = accepted.split("\n").map((a) => a.trim()).filter(Boolean);
      if (list.length === 0) return setState({ status: "error", message: "Add at least one accepted answer." });
      if (list.length > LIMITS.maxAccepted) return setState({ status: "error", message: `List at most ${LIMITS.maxAccepted} accepted answers.` });
      input = { type, ...base, accepted: list };
    }
    setPending(true);
    setState({ status: "idle" });
    const res = question
      ? await apiRequest(`/api/admin/cbt/questions/${question.id}`, { method: "PUT", body: input })
      : await apiRequest(`/api/admin/cbt/tests/${slug}/questions`, { method: "POST", body: { questions: [input] } });
    setPending(false);
    if (!res.ok) return setState(failureState(res.error));
    if (question) {
      await onSaved();
      onCancel?.();
      return;
    }
    setPrompt("");
    setOptions(["", "", "", ""]);
    setCorrect(null);
    setAccepted("");
    setExplanation("");
    setState({ status: "success", message: "Question added." });
    await onSaved();
  }

  const optionErrors = [...(questionErrors(state, "options") ?? []), ...(questionErrors(state, "correct") ?? [])];

  return (
    <form onSubmit={(e) => void onSubmit(e)} className={cn("space-y-4 rounded-xl p-6", question ? "bg-brand-tint/50" : "bg-card ring-1 ring-foreground/10")}>
      {question ? (
        <p className="text-sm text-muted-foreground">Scores already given keep their marks; later attempts use the change.</p>
      ) : (
        <div>
          <h3 className="font-heading text-lg font-semibold text-primary">Add a question</h3>
          <p className="mt-1 text-sm text-muted-foreground">Multiple choice with one correct option, or a short answer typed in.</p>
        </div>
      )}
      <FormNotice state={state} />

      <div role="radiogroup" aria-label="Question type" className="flex flex-wrap gap-2">
        {(
          [
            ["mcq", "Multiple choice"],
            ["short", "Short answer"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={type === value}
            onClick={() => setType(value)}
            className={cn(
              "h-9 rounded-full px-4 text-sm font-medium ring-1 ring-foreground/10 transition-colors",
              type === value ? "bg-primary text-primary-foreground" : "bg-card text-foreground hover:bg-brand-tint",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <Field data-invalid={!!questionErrors(state, "subject") || undefined}>
        <FieldLabel htmlFor={`${id}-subject`}>Subject</FieldLabel>
        <Input
          id={`${id}-subject`}
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          list={`${id}-subjects`}
          maxLength={LIMITS.subject}
          placeholder="e.g. Algebra"
          className="h-10"
          required
        />
        <datalist id={`${id}-subjects`}>
          {subjects.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <FieldError errors={questionErrors(state, "subject")} />
      </Field>

      <Field data-invalid={!!questionErrors(state, "prompt") || undefined}>
        <FieldLabel htmlFor={`${id}-prompt`}>Question</FieldLabel>
        <Textarea id={`${id}-prompt`} value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} maxLength={LIMITS.prompt} dir="auto" required />
        <FieldError errors={questionErrors(state, "prompt")} />
      </Field>

      {type === "mcq" ? (
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">Options (tick the correct one)</legend>
          {options.map((option, i) => (
            <div key={i} className="flex items-center gap-2">
              <label className="flex shrink-0 items-center gap-1.5 text-sm font-semibold text-muted-foreground">
                <input
                  type="radio"
                  name={`${id}-correct`}
                  checked={correct === i}
                  onChange={() => setCorrect(i)}
                  className="size-4 accent-primary"
                  aria-label={`Option ${optionLetter(i)} is correct`}
                />
                {optionLetter(i)}
              </label>
              <Input
                value={option}
                onChange={(e) => setOptions((current) => current.map((o, j) => (j === i ? e.target.value : o)))}
                maxLength={LIMITS.option}
                dir="auto"
                aria-label={`Option ${optionLetter(i)}`}
                className={cn("h-10", correct === i && "border-brand-green ring-1 ring-brand-green/40")}
              />
              {options.length > LIMITS.minOptions && (
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => removeOption(i)} aria-label={`Remove option ${optionLetter(i)}`}>
                  <HugeiconsIcon icon={Delete02Icon} />
                </Button>
              )}
            </div>
          ))}
          {options.length < LIMITS.maxOptions && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setOptions((o) => [...o, ""])}>
              <HugeiconsIcon icon={Add01Icon} data-icon="inline-start" />
              Add option
            </Button>
          )}
          <FieldError errors={optionErrors.length > 0 ? optionErrors : undefined} />
        </fieldset>
      ) : (
        <Field data-invalid={!!questionErrors(state, "accepted") || undefined}>
          <FieldLabel htmlFor={`${id}-accepted`}>Accepted answers, one per line</FieldLabel>
          <Textarea id={`${id}-accepted`} value={accepted} onChange={(e) => setAccepted(e.target.value)} rows={2} dir="auto" placeholder={"32\nthirty two"} required />
          <p className="text-xs text-muted-foreground">Capitals and spaces don&apos;t matter when marking.</p>
          <FieldError errors={questionErrors(state, "accepted")} />
        </Field>
      )}

      <Field data-invalid={!!questionErrors(state, "explanation") || undefined}>
        <FieldLabel htmlFor={`${id}-explanation`}>Explanation</FieldLabel>
        <Textarea
          id={`${id}-explanation`}
          value={explanation}
          onChange={(e) => setExplanation(e.target.value)}
          rows={2}
          maxLength={LIMITS.explanation}
          dir="auto"
          placeholder="Shown to members with the correct answer after they submit."
          required
        />
        <FieldError errors={questionErrors(state, "explanation")} />
      </Field>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : question ? "Save question" : "Add question"}
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

const PASTE_EXAMPLE = [
  "Subject: Algebra",
  "1. If 3x + 7 = 22, what is x?",
  "A. 3",
  "B. 5",
  "C. 7",
  "Answer: B",
  "Explanation: 3x = 15, so x = 5.",
  "",
  "2. Evaluate 2^3 × 2^2.",
  "Answer: 32; thirty two",
  "Explanation: 2^(3+2) = 2^5 = 32.",
].join("\n");

/** Many questions at once from plain text, checked here and sent in one add call. */
function PasteQuestions({ slug, defaultSubject, onAdded }: { slug: string; defaultSubject: string; onAdded: () => Promise<void> }) {
  const [text, setText] = useState("");
  // Follows the latest subject in the bank until someone types their own.
  const [typedSubject, setSubject] = useState<string | null>(null);
  const subject = typedSubject ?? defaultSubject;
  const [state, setState] = useState<FormState>({ status: "idle" });
  const [pending, setPending] = useState(false);
  const parsed = parsePastedQuestions(text, subject);
  const count = parsed.questions.length;

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (count === 0 || parsed.errors.length > 0) return;
    setPending(true);
    setState({ status: "idle" });
    const res = await apiRequest(`/api/admin/cbt/tests/${slug}/questions`, { method: "POST", body: { questions: parsed.questions } });
    setPending(false);
    if (!res.ok) return setState(failureState(res.error));
    setText("");
    setState({ status: "success", message: `${plural(count, "question")} added.` });
    await onAdded();
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="space-y-4 rounded-xl bg-card p-6 ring-1 ring-foreground/10">
      <div>
        <h3 className="font-heading text-lg font-semibold text-primary">Paste many questions</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Leave a blank line between questions. Give options as A. B. C., then an Answer: line with the letter, then an Explanation: line.
          With no options it is a short answer: list every accepted answer after Answer:, separated by semicolons. A Subject: line changes the
          subject from that question on.
        </p>
      </div>
      <FormNotice state={state} />
      <TextField name="pasteSubject" label="Subject" state={state} value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={LIMITS.subject} description="For questions without a Subject: line." />
      <TextAreaField
        name="pasteText"
        label="Questions"
        state={state}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={PASTE_EXAMPLE}
        rows={10}
        dir="auto"
        className="font-mono text-xs md:text-xs"
      />
      {text.trim() !== "" && (
        <div role="status" className={cn("rounded-lg p-4 text-sm", parsed.errors.length > 0 ? "bg-destructive/10 text-destructive" : "bg-brand-tint text-primary")}>
          {parsed.errors.length > 0 ? (
            <>
              <p className="font-semibold">Fix these before adding:</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {parsed.errors.slice(0, 8).map((e) => (
                  <li key={e}>{e}</li>
                ))}
                {parsed.errors.length > 8 && <li>…and {parsed.errors.length - 8} more.</li>}
              </ul>
            </>
          ) : (
            <p>
              {plural(count, "question")} ready: {parsed.questions.filter((q) => q.type === "mcq").length} multiple choice,{" "}
              {parsed.questions.filter((q) => q.type === "short").length} short answer.
            </p>
          )}
        </div>
      )}
      <Button type="submit" disabled={pending || count === 0 || parsed.errors.length > 0}>
        <HugeiconsIcon icon={Upload01Icon} data-icon="inline-start" />
        {pending ? "Adding…" : count > 0 ? `Add ${plural(count, "question")}` : "Add questions"}
      </Button>
    </form>
  );
}

function QuestionList({
  slug,
  questions,
  subjects,
  onChanged,
}: {
  slug: string;
  questions: AdminQuestion[];
  subjects: string[];
  onChanged: () => Promise<void>;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function remove(q: AdminQuestion, index: number) {
    if (!window.confirm(`Delete question ${index + 1}?`)) return;
    setBusy(q.id);
    setError(null);
    const res = await apiRequest(`/api/admin/cbt/questions/${q.id}`, { method: "DELETE" });
    setBusy(null);
    if (!res.ok) return setError(res.error.message);
    await onChanged();
  }

  if (questions.length === 0) {
    return <p className="rounded-xl bg-muted/50 p-5 text-sm text-muted-foreground">No questions yet. Add them one at a time or paste several at once.</p>;
  }

  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      <ol className="space-y-3">
        {questions.map((q, i) => (
          <li key={q.id} className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
            {editing === q.id ? (
              <QuestionForm key={q.id} slug={slug} question={q} subjects={subjects} onSaved={onChanged} onCancel={() => setEditing(null)} />
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 gap-3">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-tint text-sm font-semibold text-primary">{i + 1}</span>
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground">
                        {q.subject} · {q.type === "mcq" ? "Multiple choice" : "Short answer"}
                      </p>
                      <p dir="auto" className="mt-1 font-medium whitespace-pre-line">
                        {q.prompt}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(q.id)}>
                      <HugeiconsIcon icon={Edit02Icon} data-icon="inline-start" />
                      Edit
                    </Button>
                    <Button type="button" variant="ghost" size="sm" disabled={busy === q.id} onClick={() => void remove(q, i)} className="text-destructive">
                      <HugeiconsIcon icon={Delete02Icon} data-icon="inline-start" />
                      Delete
                    </Button>
                  </div>
                </div>
                {q.options ? (
                  <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                    {q.options.map((option, oi) => {
                      const right = q.acceptedAnswers.includes(option.id);
                      return (
                        <li
                          key={option.id}
                          className={cn(
                            "flex items-center gap-2 rounded-lg border px-3 py-2 text-sm",
                            right ? "border-brand-green/40 bg-brand-green/5 font-medium" : "text-muted-foreground",
                          )}
                        >
                          <span className="w-4 shrink-0 font-semibold">{optionLetter(oi)}</span>
                          <span dir="auto" className="min-w-0 flex-1">
                            {option.text}
                          </span>
                          {right && <HugeiconsIcon icon={CheckmarkCircle02Icon} size={16} className="shrink-0 text-brand-green" aria-label="Correct" />}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm">
                    <span className="text-muted-foreground">Accepted: </span>
                    <span dir="auto" className="font-medium">
                      {q.acceptedAnswers.join(" · ")}
                    </span>
                  </p>
                )}
                <p dir="auto" className="mt-3 text-sm whitespace-pre-line text-muted-foreground">
                  {q.explanation}
                </p>
              </>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

function Results({ slug, initial }: { slug: string; initial: AdminAttempt[] }) {
  const [attempts, setAttempts] = useState(initial);
  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string>();
  const q = query.trim().toLowerCase();
  const rows = q ? attempts.filter((a) => a.fullName.toLowerCase().includes(q) || a.matricNumber.includes(q)) : attempts;

  async function refresh() {
    setRefreshing(true);
    const res = await apiRequest<{ attempts: AdminAttempt[] }>(`/api/admin/cbt/tests/${slug}/attempts`);
    setRefreshing(false);
    if (!res.ok) return setError(res.error.message);
    setError(undefined);
    setAttempts(res.data.attempts);
  }

  return (
    <section aria-labelledby="cbt-results-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="cbt-results-heading" className="font-heading text-xl font-semibold text-primary">
          Results ({attempts.length})
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name or matric…" aria-label="Search results by name or matric number" className="h-9 w-56" />
          <Button type="button" variant="outline" onClick={() => void refresh()} disabled={refreshing}>
            {refreshing ? "Refreshing…" : "Refresh"}
          </Button>
        </div>
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {attempts.length === 0 ? (
        <p className="rounded-xl bg-muted/50 p-5 text-sm text-muted-foreground">Nobody has taken this test yet.</p>
      ) : (
        // contain-inline-size: the wide table scrolls inside this box instead of widening the page on phones.
        <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10 contain-inline-size">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Member</th>
                <th className="px-4 py-3 font-medium">Score</th>
                <th className="px-4 py-3 font-medium">By subject</th>
                <th className="px-4 py-3 font-medium">Finished</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((a) => (
                <tr key={a.id} className="align-top">
                  <td className="px-4 py-3">
                    <p className="font-medium">{a.fullName}</p>
                    <p className="text-xs text-muted-foreground">
                      {a.matricNumber} · {a.level} level
                    </p>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap tabular-nums">{scoreText(a.correct, a.total) ?? "—"}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {a.perSubject.length > 0 ? a.perSubject.map((s) => `${s.subject} ${s.correct}/${s.total}`).join(" · ") : "—"}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {a.status === "in_progress" ? (
                      <span>In progress since {formatEventWhen(a.startedAt)}</span>
                    ) : (
                      <>
                        <span className="whitespace-nowrap">{a.submittedAt ? formatEventWhen(a.submittedAt) : formatEventWhen(a.startedAt)}</span>
                        <span className="block text-xs">
                          {a.submitReason ? SUBMIT_REASONS[a.submitReason] : "Time ran out"}
                          {a.tabSwitches > 0 && ` · left the tab ${plural(a.tabSwitches, "time")}`}
                        </span>
                      </>
                    )}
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
