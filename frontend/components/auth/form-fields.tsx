"use client";

import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon, CheckmarkCircle02Icon, InformationCircleIcon, ViewIcon, ViewOffSlashIcon } from "@hugeicons/core-free-icons";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { FormState } from "@/lib/auth/form-state";
import { cn } from "@/lib/utils";

const controlClass = "h-11 rounded-lg bg-card px-3 text-base md:text-base";

type BaseProps = {
  name: string;
  label: string;
  state: FormState;
  description?: string;
};

function errorsFor(state: FormState, name: string) {
  return state.fieldErrors?.[name]?.map((message) => ({ message }));
}

/** The description and the error message, so screen readers read both with the field. */
function describedBy(id: string, description: string | undefined, hasErrors: boolean) {
  const ids = [description && `${id}-description`, hasErrors && `${id}-error`].filter(Boolean);
  return ids.length > 0 ? ids.join(" ") : undefined;
}

export function TextField({
  name,
  label,
  state,
  description,
  className,
  ...inputProps
}: BaseProps & Omit<React.ComponentProps<"input">, "name">) {
  const errors = errorsFor(state, name);
  const id = `field-${name}`;
  return (
    <Field data-invalid={!!errors || undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        name={name}
        defaultValue={state.values?.[name]}
        aria-invalid={!!errors || undefined}
        aria-describedby={describedBy(id, description, !!errors)}
        className={cn(controlClass, className)}
        {...inputProps}
      />
      {description && <FieldDescription id={`${id}-description`}>{description}</FieldDescription>}
      <FieldError id={`${id}-error`} errors={errors} />
    </Field>
  );
}

export function TextAreaField({
  name,
  label,
  state,
  description,
  className,
  ...textareaProps
}: BaseProps & Omit<React.ComponentProps<"textarea">, "name">) {
  const errors = errorsFor(state, name);
  const id = `field-${name}`;
  return (
    <Field data-invalid={!!errors || undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Textarea
        id={id}
        name={name}
        defaultValue={state.values?.[name]}
        aria-invalid={!!errors || undefined}
        aria-describedby={describedBy(id, description, !!errors)}
        className={cn("min-h-24 rounded-lg bg-card px-3 py-2.5 text-base md:text-base", className)}
        {...textareaProps}
      />
      {description && <FieldDescription id={`${id}-description`}>{description}</FieldDescription>}
      <FieldError id={`${id}-error`} errors={errors} />
    </Field>
  );
}

export function PasswordField({
  name,
  label,
  state,
  description,
  ...inputProps
}: BaseProps & Omit<React.ComponentProps<"input">, "name" | "type">) {
  const [visible, setVisible] = useState(false);
  const errors = errorsFor(state, name);
  const id = `field-${name}`;
  return (
    <Field data-invalid={!!errors || undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="relative">
        <Input
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          aria-invalid={!!errors || undefined}
          aria-describedby={describedBy(id, description, !!errors)}
          className={cn(controlClass, "pr-11")}
          {...inputProps}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-lg text-muted-foreground hover:text-primary"
        >
          <HugeiconsIcon icon={visible ? ViewOffSlashIcon : ViewIcon} size={18} />
        </button>
      </div>
      {description && <FieldDescription id={`${id}-description`}>{description}</FieldDescription>}
      <FieldError id={`${id}-error`} errors={errors} />
    </Field>
  );
}

/** Native select: opens the phone's own picker, which is fastest on low-end Android. */
export function SelectField({
  name,
  label,
  state,
  description,
  options,
  placeholder = "Select…",
  ...selectProps
}: BaseProps & {
  options: readonly (string | { value: string; label: string })[];
  placeholder?: string;
} & Omit<React.ComponentProps<"select">, "name">) {
  const errors = errorsFor(state, name);
  const id = `field-${name}`;
  return (
    <Field data-invalid={!!errors || undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="relative">
        <select
          id={id}
          name={name}
          defaultValue={state.values?.[name] ?? ""}
          aria-invalid={!!errors || undefined}
          aria-describedby={describedBy(id, description, !!errors)}
          className={cn(
            controlClass,
            "w-full appearance-none border border-input pr-10 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20",
          )}
          {...selectProps}
        >
          <option value="" disabled>
            {placeholder}
          </option>
          {options.map((o) => {
            const { value, label: text } = typeof o === "string" ? { value: o, label: o } : o;
            return (
              <option key={value} value={value}>
                {text}
              </option>
            );
          })}
        </select>
        <HugeiconsIcon icon={ArrowDown01Icon} size={18} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground" />
      </div>
      {description && <FieldDescription id={`${id}-description`}>{description}</FieldDescription>}
      <FieldError id={`${id}-error`} errors={errors} />
    </Field>
  );
}

/** Two-or-more option choice rendered as large tappable cards. */
export function ChoiceField({
  name,
  label,
  state,
  options,
  required,
}: BaseProps & { options: readonly { value: string; label: string }[]; required?: boolean }) {
  const errors = errorsFor(state, name);
  const id = `field-${name}`;
  return (
    <fieldset data-invalid={!!errors || undefined} aria-describedby={errors ? `${id}-error` : undefined} className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div className="grid grid-cols-2 gap-3">
        {options.map((o) => (
          <label
            key={o.value}
            className="flex h-11 cursor-pointer items-center justify-center rounded-lg border border-input bg-card text-base font-medium transition has-checked:border-primary has-checked:bg-brand-tint has-checked:text-primary has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              defaultChecked={state.values?.[name] === o.value}
              required={required}
              className="sr-only"
            />
            {o.label}
          </label>
        ))}
      </div>
      <FieldError id={`${id}-error`} errors={errors} />
    </fieldset>
  );
}

/**
 * Form-level message. The live region is always in the page, so screen readers announce a new
 * message when it appears (errors assertively, everything else politely).
 */
export function FormNotice({ state, children }: { state: FormState; children?: React.ReactNode }) {
  const show = state.status !== "idle" && !!state.message;
  const isError = state.status === "error";
  return (
    <div aria-live={isError ? "assertive" : "polite"} aria-atomic="true">
      {show && (
        <div
          className={cn(
            "flex gap-3 rounded-lg p-4 text-sm",
            isError ? "bg-destructive/10 text-destructive" : "bg-brand-tint text-primary",
          )}
        >
          <HugeiconsIcon icon={isError ? InformationCircleIcon : CheckmarkCircle02Icon} size={20} className="shrink-0" />
          <div className="space-y-2">
            <p>{state.message}</p>
            {children}
          </div>
        </div>
      )}
    </div>
  );
}
