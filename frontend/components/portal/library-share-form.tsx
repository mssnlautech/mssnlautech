"use client";

import { useState } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { CheckmarkCircle02Icon, InformationCircleIcon } from "@hugeicons/core-free-icons";
import { FormNotice, SelectField, TextAreaField, TextField } from "@/components/auth/form-fields";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { apiRequest } from "@/lib/api/client";
import { failureState, formValues, type FormState } from "@/lib/auth/form-state";
import { useFormSubmit } from "@/lib/auth/use-form-submit";
import {
  LIBRARY_EXTENSIONS,
  LIBRARY_MAX_FILE_BYTES,
  LIBRARY_MINE_PATH,
  fileExtension,
  materialTypes,
  normaliseCourseCode,
  semesters,
} from "@/lib/library";
import { cn } from "@/lib/utils";

// Sharing a material, all from the browser:
//   1. POST /api/library/materials              the details; the backend answers with an upload URL
//   2. PUT  <upload URL>                         the file, straight to object storage
//   3. POST /api/library/materials/:id/complete  the backend checks the file arrived and is what it says
// The rules are the backend's (backend/src/domain/library.ts); the checks here are for quick feedback.

type Upload = { method: "PUT"; url: string; headers: Record<string, string> };
type Started = { id: string; upload: Upload };
type Completed = { status: string; duplicateOf: { id: string; title: string; status: string } | null };
type Done = { title: string; duplicateOf: Completed["duplicateOf"] };

const NOT_SURE = "unknown";

/** XHR rather than fetch, for upload progress: a 20 MB scan takes a while on a phone. */
function put(upload: Upload, file: File, onProgress: (fraction: number) => void) {
  return new Promise<boolean>((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", upload.url);
    for (const [name, value] of Object.entries(upload.headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = xhr.onabort = xhr.ontimeout = () => resolve(false);
    xhr.send(file);
  });
}

// No `values` in these states: the fields are uncontrolled and keep what was typed.
const fieldError = (name: string, message: string): FormState => ({
  status: "error",
  message: "Please fix the highlighted fields.",
  fieldErrors: { [name]: [message] },
});

/** The backend names file problems "file.name" and "file.size"; the form has one file field. */
function withFileErrors(state: FormState): FormState {
  const errors = state.fieldErrors;
  const messages = [...(errors?.["file.name"] ?? []), ...(errors?.["file.size"] ?? []), ...(errors?.file ?? [])];
  return messages.length > 0 ? { ...state, fieldErrors: { ...errors, file: messages } } : state;
}

/** Best effort: an unfinished upload shouldn't sit in "My uploads". */
const discard = (id: string) => apiRequest(`/api/library/me/materials/${id}`, { method: "DELETE" });

export function LibraryShareForm() {
  const { state, setState, pending, run } = useFormSubmit();
  const [progress, setProgress] = useState<number | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [formKey, setFormKey] = useState(0);
  const fileErrors = state.fieldErrors?.file?.map((message) => ({ message }));

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const values = formValues(element);
    const file = (new FormData(element).get("file") as File | null) ?? null;

    void run(async () => {
      const code = normaliseCourseCode(values.courseCode ?? "");
      if (!code) return fieldError("courseCode", "Enter the course code, e.g. CSC 301.");
      if (!file || file.size === 0) return fieldError("file", "Choose the file to share.");
      if (!(LIBRARY_EXTENSIONS as readonly string[]).includes(fileExtension(file.name))) {
        return fieldError("file", "Upload a PDF, Word or PowerPoint file, or a photo (.pdf, .docx, .pptx, .jpg, .png, .webp).");
      }
      if (file.size > LIBRARY_MAX_FILE_BYTES) return fieldError("file", `The file must be ${LIBRARY_MAX_FILE_BYTES / 1024 / 1024} MB or smaller.`);

      const optional = (name: string) => {
        const v = (values[name] ?? "").trim();
        return v && v !== NOT_SURE ? v : undefined;
      };
      const started = await apiRequest<Started>("/api/library/materials", {
        method: "POST",
        body: {
          title: values.title ?? "",
          courseCode: code,
          courseTitle: values.courseTitle ?? "",
          type: values.type ?? "",
          session: optional("session"),
          semester: optional("semester"),
          description: optional("description"),
          file: { name: file.name, size: file.size },
        },
      });
      if (!started.ok) return withFileErrors(failureState(started.error));

      setProgress(0);
      const uploaded = await put(started.data.upload, file, setProgress);
      if (!uploaded) {
        setProgress(null);
        await discard(started.data.id);
        return { status: "error", message: "The upload didn't go through. Check your connection and press Share again." };
      }

      const completed = await apiRequest<Completed>(`/api/library/materials/${started.data.id}/complete`, { method: "POST" });
      setProgress(null);
      if (!completed.ok) {
        if (completed.error.status !== 415) await discard(started.data.id); // a 415 is already gone
        const message =
          completed.error.code === "file_too_large"
            ? `The file must be ${LIBRARY_MAX_FILE_BYTES / 1024 / 1024} MB or smaller.`
            : completed.error.code === "upload_missing"
              ? "We didn't receive your file. Check your connection and press Share again."
              : completed.error.message;
        return fieldError("file", message);
      }

      setDone({ title: values.title?.trim() || "Your material", duplicateOf: completed.data.duplicateOf });
      return { status: "idle" };
    });
  }

  if (done) {
    return (
      <div className="rounded-xl bg-card p-6 shadow-xs ring-1 ring-foreground/10 sm:p-8">
        <div className="flex gap-3 text-primary">
          <HugeiconsIcon icon={CheckmarkCircle02Icon} size={28} className="shrink-0" />
          <div>
            <h2 className="font-heading text-xl font-semibold">Thank you. “{done.title}” is waiting for review.</h2>
            <p className="mt-2 text-muted-foreground">
              A reviewer from the Academic directorate checks every file before it appears in the library. You&apos;ll see the decision
              in My uploads.
            </p>
            {done.duplicateOf && (
              <p className="mt-3 flex gap-2 rounded-lg bg-brand-tint p-3 text-sm">
                <HugeiconsIcon icon={InformationCircleIcon} size={18} className="shrink-0" />
                <span>
                  The same file is already {done.duplicateOf.status === "approved" ? "in the library" : "waiting for review"} as “
                  {done.duplicateOf.title}”, so the reviewer may not add this copy.
                </span>
              </p>
            )}
          </div>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button
            className="h-10 px-4"
            onClick={() => {
              setDone(null);
              setState({ status: "idle" });
              setFormKey((k) => k + 1);
            }}
          >
            Share another
          </Button>
          <Link href={LIBRARY_MINE_PATH} className={cn(buttonVariants({ variant: "outline" }), "h-10 px-4")}>
            See my uploads
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form
      key={formKey}
      onSubmit={onSubmit}
      noValidate
      className="space-y-5 rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 sm:p-8"
    >
      <FormNotice state={state} />

      <TextField name="title" label="Title" state={state} required maxLength={120} placeholder="e.g. Past questions 2018–2023" />

      <div className="grid gap-5 sm:grid-cols-[minmax(0,12rem)_1fr]">
        <TextField
          name="courseCode"
          label="Course code"
          state={state}
          required
          maxLength={20}
          autoCapitalize="characters"
          placeholder="CSC 301"
        />
        <TextField name="courseTitle" label="Course title" state={state} required maxLength={120} placeholder="e.g. Operating Systems I" />
      </div>

      <SelectField name="type" label="Kind of material" state={state} required options={materialTypes} />

      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          name="session"
          label="Session (optional)"
          state={state}
          maxLength={9}
          inputMode="numeric"
          placeholder="2024/2025"
          description="The session the material is from, if you know it."
        />
        <SelectField
          name="semester"
          label="Semester (optional)"
          state={state}
          placeholder="Choose…"
          options={[...semesters, { value: NOT_SURE, label: "Not sure" }]}
        />
      </div>

      <TextAreaField
        name="description"
        label="Description (optional)"
        state={state}
        maxLength={500}
        placeholder="What's in it, e.g. “Chapters 1–5, with worked examples”."
      />

      <Field data-invalid={!!fileErrors || undefined}>
        <FieldLabel htmlFor="field-file">File</FieldLabel>
        <input
          id="field-file"
          name="file"
          type="file"
          required
          accept={LIBRARY_EXTENSIONS.join(",")}
          aria-invalid={!!fileErrors || undefined}
          aria-describedby={fileErrors ? "field-file-description field-file-error" : "field-file-description"}
          className="block w-full cursor-pointer rounded-lg border border-input bg-card text-sm file:mr-3 file:h-11 file:cursor-pointer file:border-0 file:bg-brand-tint file:px-4 file:font-medium file:text-primary"
        />
        <FieldDescription id="field-file-description">
          PDF, Word, PowerPoint or a clear photo, up to {LIBRARY_MAX_FILE_BYTES / 1024 / 1024} MB. Share only what you may share: your own notes,
          past questions, or slides your lecturer handed out.
        </FieldDescription>
        <FieldError id="field-file-error" errors={fileErrors} />
      </Field>

      {progress !== null && (
        <div aria-live="polite">
          <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Upload progress" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full bg-primary transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{progress < 1 ? `Uploading… ${Math.round(progress * 100)}%` : "Checking the file…"}</p>
        </div>
      )}

      <Button type="submit" disabled={pending} className="h-11 w-full px-6 sm:w-auto">
        {pending ? "Sharing…" : "Share for review"}
      </Button>
    </form>
  );
}
