"use client";

import { memo, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { CheckmarkCircle02Icon, WhatsappIcon } from "@hugeicons/core-free-icons";
import { FormNotice, SelectField, TextField } from "@/components/auth/form-fields";
import { Turnstile, type TurnstileHandle } from "@/components/auth/turnstile";
import { Button, buttonVariants } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { apiRequest } from "@/lib/api/client";
import { failureState, type FormState } from "@/lib/auth/form-state";
import { useFormSubmit } from "@/lib/auth/use-form-submit";
import { goldenInk, goldenInkStage } from "@/lib/content/golden-ink";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

// The Golden Ink submission form. Three steps, all from the browser:
//   1. POST /api/golden-ink/submissions       the details; the backend answers with upload URLs
//   2. PUT  <upload URLs>                     the essay (and a fresher's acceptance fee receipt), straight to object storage
//   3. POST /api/golden-ink/submissions/:id/complete   the backend checks the file arrived
// Rules are enforced by the backend (backend/src/domain/golden-ink.ts); the checks here are for
// quick feedback only.

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const FILE_EXTENSIONS = [".pdf", ".doc", ".docx"];
const RECEIPT_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".pdf"];
const deadline = new Date(goldenInk.deadline).getTime();

type Upload = { method: "PUT"; url: string; headers: Record<string, string> };
// The API still calls the receipt admissionLetter: its first name, kept so older forms keep working.
type Started = { id: string; upload: Upload; uploads?: { essay: Upload; admissionLetter: Upload | null } };
type Step = "details" | "upload" | "confirm";
const stepLabel: Record<Step, string> = { details: "Checking your details…", upload: "Uploading your files…", confirm: "Finishing up…" };

const put = (upload: Upload, body: File) =>
  fetch(upload.url, { method: "PUT", headers: upload.headers, body })
    .then((res) => res.ok)
    .catch(() => false);

const fieldError = (name: string, message: string): FormState => ({ status: "error", message: "Please fix the highlighted fields.", fieldErrors: { [name]: [message] } });

/** The backend names file problems "file.name", "admissionLetter.size" and so on; the form has one field for each file. */
function withFileErrors(state: FormState): FormState {
  let errors = state.fieldErrors;
  for (const field of ["file", "admissionLetter"]) {
    const messages = [...(errors?.[`${field}.name`] ?? []), ...(errors?.[`${field}.size`] ?? []), ...(errors?.[field] ?? [])];
    if (messages.length > 0) errors = { ...errors, [field]: messages };
  }
  return errors === state.fieldErrors ? state : { ...state, fieldErrors: errors };
}

/** Submit section of the Golden Ink page: the form while entries are open, a notice otherwise. */
export function GoldenInkSubmit() {
  const now = useNow();
  // Before hydration the time is unknown, so assume entries are open until the stage says otherwise.
  const open = goldenInkStage === "open" && (now === null || now.getTime() < deadline);
  if (!open) {
    return (
      <p className="rounded-xl bg-brand-tint p-6 text-lg text-primary">
        Submissions have closed. {goldenInkStage === "results" ? "The final rankings are at the top of this page." : "Judging is under way; rankings will be published on this page."}
      </p>
    );
  }
  return <GoldenInkForm />;
}

// memo: the clock in GoldenInkSubmit ticks every second, and the form has no reason to re-render with it.
const GoldenInkForm = memo(function GoldenInkForm() {
  const turnstile = useRef<TurnstileHandle>(null);
  const { state, pending, run } = useFormSubmit();
  const [category, setCategory] = useState("");
  const [step, setStep] = useState<Step>("details");
  const [received, setReceived] = useState<string | null>(null);
  const chosen = goldenInk.categories.find((c) => c.id === category);
  const errors = (name: string) => state.fieldErrors?.[name]?.map((message) => ({ message }));

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    const file = data.get("file");
    // Freshers (100 Level) attach their acceptance fee receipt; 200 Level and above need only the matric number.
    const fresher = text("category") === "freshers";
    const receipt = data.get("admissionLetter");

    void run(async () => {
      if (!data.get("question")) return fieldError("question", "Choose the question you answered.");
      if (!(file instanceof File) || file.size === 0) return fieldError("file", "Choose your essay file.");
      if (!FILE_EXTENSIONS.some((ext) => file.name.toLowerCase().endsWith(ext))) return fieldError("file", "Upload a PDF or Word document (.pdf, .doc or .docx).");
      if (file.size > MAX_FILE_BYTES) return fieldError("file", "The file must be 5 MB or smaller.");
      if (fresher) {
        if (!(receipt instanceof File) || receipt.size === 0) return fieldError("admissionLetter", "Add a screenshot or photo of your acceptance fee receipt.");
        if (!RECEIPT_EXTENSIONS.some((ext) => receipt.name.toLowerCase().endsWith(ext))) {
          return fieldError("admissionLetter", "Upload a screenshot or photo (.jpg, .png, .webp, .heic) or a PDF of your acceptance fee receipt.");
        }
        if (receipt.size > MAX_FILE_BYTES) return fieldError("admissionLetter", "The acceptance fee receipt must be 5 MB or smaller.");
      }
      const receiptFile = fresher && receipt instanceof File ? receipt : null;
      if (data.get("confirmOriginal") !== "on") return fieldError("confirmOriginal", "Confirm that you wrote the essay yourself.");
      const token = turnstile.current?.token();
      if (!token) return { status: "error", message: "Please complete the security check, then press Submit again." };

      setStep("details");
      const email = text("email");
      const started = await apiRequest<Started>("/api/golden-ink/submissions", {
        method: "POST",
        body: {
          fullName: text("fullName"),
          matricNumber: text("matricNumber"),
          email,
          category: text("category"),
          question: Number(data.get("question")),
          confirmOriginal: true,
          file: { name: file.name, size: file.size },
          ...(receiptFile ? { admissionLetter: { name: receiptFile.name, size: receiptFile.size } } : {}),
          turnstileToken: token,
        },
      });
      // Tokens are single use: a fresh check for the next attempt, whatever happened.
      turnstile.current?.reset();
      if (!started.ok) return withFileErrors(failureState(started.error));

      setStep("upload");
      const receiptUpload = started.data.uploads?.admissionLetter ?? null;
      if (receiptFile && !receiptUpload) {
        return { status: "error", message: "We couldn't take your acceptance fee receipt just now. Please try again in a few minutes." };
      }
      const [essayDone, receiptDone] = await Promise.all([
        put(started.data.upload, file),
        receiptFile && receiptUpload ? put(receiptUpload, receiptFile) : Promise.resolve(true),
      ]);
      if (!essayDone || !receiptDone) {
        const what = !essayDone && !receiptDone ? "Your files" : !essayDone ? "Your essay" : "Your acceptance fee receipt";
        return { status: "error", message: `${what} did not finish uploading. Check your connection, complete the security check and press Submit again.` };
      }

      setStep("confirm");
      const done = await apiRequest(`/api/golden-ink/submissions/${started.data.id}/complete`, { method: "POST" });
      if (!done.ok) return failureState(done.error);
      setReceived(email);
    });
  }

  if (received) {
    return (
      <div role="status" className="rounded-xl bg-card p-6 shadow-xs ring-2 ring-brand-green sm:p-8">
        <p className="flex items-center gap-2 font-heading text-xl font-semibold text-brand-green">
          <HugeiconsIcon icon={CheckmarkCircle02Icon} size={26} className="shrink-0" />
          Your essay has been received
        </p>
        <p className="mt-3 text-muted-foreground">
          We have sent a confirmation to <span className="font-medium text-foreground">{received}</span>. Your score, feedback and
          certificate will go to the same address after judging. Each person may enter once, so this entry is final.
        </p>
        <a
          href={goldenInk.whatsAppGroupUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-6 h-11 px-5 text-base")}
        >
          <HugeiconsIcon icon={WhatsappIcon} data-icon="inline-start" />
          Join the WhatsApp group for updates
        </a>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6 rounded-xl bg-card p-6 shadow-xs ring-1 ring-foreground/10 sm:p-8">
      <FormNotice state={state} />

      <div className="grid gap-6 sm:grid-cols-2">
        <TextField name="fullName" label="Full name" state={state} autoComplete="name" maxLength={120} required />
        <TextField
          name="matricNumber"
          label="Matric number"
          state={state}
          autoComplete="off"
          autoCapitalize="characters"
          maxLength={24}
          description="Freshers without one yet can leave this blank: your acceptance fee receipt is enough."
          required={category !== "freshers"}
        />
      </div>
      <TextField
        name="email"
        label="Email address"
        type="email"
        inputMode="email"
        autoComplete="email"
        maxLength={254}
        state={state}
        description="Use one you check: your confirmation, feedback and certificate go here."
        required
      />

      <SelectField
        name="category"
        label="Category"
        state={state}
        placeholder="Choose your category…"
        options={goldenInk.categories.map((c) => ({ value: c.id, label: `${c.name.replace(" Category", "")} (${c.who})` }))}
        onChange={(e) => setCategory(e.target.value)}
        required
      />

      {/* Only the chosen category's questions; the key clears the choice when the category changes. */}
      {chosen && (
        <fieldset key={chosen.id} data-invalid={!!errors("question") || undefined} className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Question selected</legend>
          <div className="space-y-3">
            {chosen.questions.map((q, i) => (
              <label
                key={q}
                className="flex cursor-pointer gap-3 rounded-lg border border-input bg-card p-4 transition has-checked:border-primary has-checked:bg-brand-tint has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
              >
                <input type="radio" name="question" value={i + 1} className="mt-1 size-4 shrink-0 accent-primary" />
                <span>
                  <span className="font-medium text-primary">Question {i + 1}. </span>
                  {q}
                </span>
              </label>
            ))}
          </div>
          <FieldError errors={errors("question")} />
        </fieldset>
      )}

      <div data-invalid={!!errors("file") || undefined} className="flex flex-col gap-2">
        <label htmlFor="field-file" className="text-sm font-medium">
          Essay upload
        </label>
        <input
          id="field-file"
          name="file"
          type="file"
          accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          aria-invalid={!!errors("file") || undefined}
          aria-describedby="field-file-description"
          required
          className="w-full rounded-lg border border-input bg-card text-base file:mr-4 file:h-11 file:cursor-pointer file:border-0 file:bg-brand-tint file:px-4 file:font-medium file:text-primary aria-invalid:border-destructive"
        />
        <p id="field-file-description" className="text-sm text-muted-foreground">
          PDF or Word (.pdf, .doc, .docx), 5 MB or smaller. Maximum {goldenInk.maxWords.toLocaleString("en-NG")} words.
        </p>
        <FieldError errors={errors("file")} />
      </div>

      {/* Freshers only: 200 Level and above are identified by their matric number alone. */}
      {category === "freshers" && (
        <div data-invalid={!!errors("admissionLetter") || undefined} className="flex flex-col gap-2">
          <label htmlFor="field-acceptance-receipt" className="text-sm font-medium">
            Acceptance fee receipt
          </label>
          <input
            id="field-acceptance-receipt"
            name="admissionLetter"
            type="file"
            accept="image/*,.heic,.heif,.pdf,application/pdf"
            aria-invalid={!!errors("admissionLetter") || undefined}
            aria-describedby="field-acceptance-receipt-description"
            required
            className="w-full rounded-lg border border-input bg-card text-base file:mr-4 file:h-11 file:cursor-pointer file:border-0 file:bg-brand-tint file:px-4 file:font-medium file:text-primary aria-invalid:border-destructive"
          />
          <p id="field-acceptance-receipt-description" className="text-sm text-muted-foreground">
            For Freshers (100 Level): a screenshot or photo of your LAUTECH acceptance fee receipt (JPG, PNG, WebP, HEIC or PDF), 5 MB or smaller.
          </p>
          <FieldError errors={errors("admissionLetter")} />
        </div>
      )}

      <div data-invalid={!!errors("confirmOriginal") || undefined} className="flex flex-col gap-2">
        <label className="flex cursor-pointer gap-3 rounded-lg bg-brand-tint p-4 font-medium text-primary">
          <input type="checkbox" name="confirmOriginal" required className="mt-1 size-4 shrink-0 accent-primary" />
          I confirm this essay was written by me, not AI.
        </label>
        <FieldError errors={errors("confirmOriginal")} />
      </div>

      <Turnstile ref={turnstile} action="golden-ink" />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" size="lg" disabled={pending} className="h-11 px-6 text-base">
          {pending ? stepLabel[step] : "Submit your essay"}
        </Button>
        <p className="text-sm text-muted-foreground">One submission per person. You cannot change it afterwards.</p>
      </div>
    </form>
  );
});
