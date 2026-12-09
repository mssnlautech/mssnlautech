"use client";

import { useEffect, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft01Icon, ArrowRight01Icon, Mail01Icon } from "@hugeicons/core-free-icons";
import { ChoiceField, FormNotice, PasswordField, SelectField, TextField } from "@/components/auth/form-fields";
import { ResendVerification } from "@/components/auth/resend-verification";
import { Turnstile, type TurnstileHandle } from "@/components/auth/turnstile";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api/client";
import { FULL_NAME_MAX_LENGTH, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/auth/config";
import { failureState, formValues, invalidState, type FormState } from "@/lib/auth/form-state";
import { registerSchema, registerStepOneFields } from "@/lib/auth/schemas";
import { useFormSubmit } from "@/lib/auth/use-form-submit";
import { faculties, genders, levels, residentialAreas } from "@/lib/content/academics";
import { cn } from "@/lib/utils";

const STEPS = ["Your account", "Student details"] as const;

function hasStepOneErrors(state: FormState) {
  return registerStepOneFields.some((f) => state.fieldErrors?.[f]);
}

/**
 * Posts normal sign-ups or the one-time first-admin setup from the browser, with Turnstile.
 */
export function RegisterForm({ firstAdminSetup = false }: { firstAdminSetup?: boolean }) {
  const { state, pending, run } = useFormSubmit();
  const turnstile = useRef<TurnstileHandle>(null);
  const [submittedEmail, setSubmittedEmail] = useState<string>();
  const [step, setStep] = useState<1 | 2>(1);
  const stepOneRef = useRef<HTMLFieldSetElement>(null);
  const stepTwoRef = useRef<HTMLFieldSetElement>(null);

  // When a step-1 field is rejected, take the member back to that step.
  const [handledState, setHandledState] = useState(state);
  if (state !== handledState) {
    setHandledState(state);
    if (hasStepOneErrors(state)) setStep(1);
  }

  function continueToStepTwo() {
    const fieldset = stepOneRef.current;
    if (!fieldset) return;
    const password = fieldset.querySelector<HTMLInputElement>('[name="password"]');
    const confirm = fieldset.querySelector<HTMLInputElement>('[name="confirmPassword"]');
    confirm?.setCustomValidity(password?.value === confirm.value ? "" : "Passwords do not match.");
    if (reportFirstInvalid(fieldset)) setStep(2);
  }

  // The form is noValidate because the hidden step's required fields would otherwise block
  // submission; each step is checked here instead, then everything again with the schema.
  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 1) return continueToStepTwo();
    if (!stepTwoRef.current || !reportFirstInvalid(stepTwoRef.current)) return;
    const values = formValues(event.currentTarget);
    void run(async (): Promise<FormState> => {
      const parsed = registerSchema.safeParse(values);
      if (!parsed.success) return invalidState(parsed.error);
      const token = turnstile.current?.token();
      if (!token) return { status: "error", message: "Please complete the security check, then try again." };
      const result = await apiRequest(firstAdminSetup ? "/api/auth/first-admin-setup" : "/api/auth/register", {
        method: "POST",
        body: firstAdminSetup ? { ...parsed.data, setupToken: values.setupToken } : parsed.data,
        turnstileToken: token,
      });
      // Tokens are single use: a fresh check for the next attempt, whatever happened.
      turnstile.current?.reset();
      if (!result.ok) return failureState(result.error);
      setSubmittedEmail(parsed.data.email);
      return { status: "success" };
    });
  }

  if (submittedEmail) return <CheckYourEmail email={submittedEmail} />;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      <StepIndicator step={step} />
      <FormNotice state={state} />

      <fieldset ref={stepOneRef} hidden={step !== 1} className="space-y-5">
        <legend className="sr-only">{STEPS[0]}</legend>
        <TextField name="fullName" label="Full name" state={state} autoComplete="name" required minLength={3} maxLength={FULL_NAME_MAX_LENGTH} />
        <TextField
          name="email"
          label="Email"
          state={state}
          type="email"
          inputMode="email"
          autoComplete="email"
          description="You'll use this to sign in. Use an address you keep: temporary inboxes aren't accepted."
          required
        />
        {firstAdminSetup && (
          <TextField
            name="setupToken"
            label="One-time setup code"
            state={state}
            type="password"
            autoComplete="off"
            description="Enter the private code provided by the site administrator."
            required
          />
        )}
        <PasswordField
          name="password"
          label="Password"
          state={state}
          autoComplete="new-password"
          minLength={PASSWORD_MIN_LENGTH}
          maxLength={PASSWORD_MAX_LENGTH}
          description={`At least ${PASSWORD_MIN_LENGTH} characters. Avoid common passwords.`}
          required
        />
        <PasswordField
          name="confirmPassword"
          label="Confirm password"
          state={state}
          autoComplete="new-password"
          onInput={(e) => e.currentTarget.setCustomValidity("")}
          required
        />
        <Button type="button" size="lg" onClick={continueToStepTwo} className="h-11 w-full text-base">
          Continue
          <HugeiconsIcon icon={ArrowRight01Icon} data-icon="inline-end" />
        </Button>
      </fieldset>

      <fieldset ref={stepTwoRef} hidden={step !== 2} className="space-y-5">
        <legend className="sr-only">{STEPS[1]}</legend>
        <TextField
          name="matricNumber"
          label="Matric number"
          state={state}
          inputMode="numeric"
          autoComplete="off"
          placeholder="e.g. 2024000000"
          pattern="20[0-9]{8}"
          title="10 digits, starting with your year of entry."
          maxLength={10}
          required
        />
        <SelectField name="faculty" label="Faculty" state={state} options={faculties} required />
        <TextField name="department" label="Department" state={state} placeholder="e.g. Computer Science" required minLength={2} />
        <div className="grid gap-5 sm:grid-cols-2">
          <SelectField
            name="level"
            label="Level"
            state={state}
            options={levels.map((l) => ({ value: l, label: `${l} Level` }))}
            required
          />
          <SelectField name="residentialArea" label="Where you live" state={state} options={residentialAreas} required />
        </div>
        <ChoiceField name="gender" label="I am a" state={state} options={genders} required />
        <Turnstile ref={turnstile} action="register" />

        <div className="flex gap-3">
          <Button type="button" variant="outline" size="lg" onClick={() => setStep(1)} className="h-11 px-4 text-base">
            <HugeiconsIcon icon={ArrowLeft01Icon} data-icon="inline-start" />
            Back
          </Button>
          <Button type="submit" size="lg" disabled={pending} className="h-11 flex-1 text-base">
            {pending ? "Creating account…" : "Create account"}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}

/** Shows the browser's message on the first invalid control. Returns true when all are valid. */
function reportFirstInvalid(fieldset: HTMLFieldSetElement) {
  for (const control of fieldset.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select")) {
    if (!control.checkValidity()) {
      control.reportValidity();
      return false;
    }
  }
  return true;
}

function StepIndicator({ step }: { step: 1 | 2 }) {
  return (
    <div>
      <p className="text-sm text-muted-foreground">
        Step {step} of {STEPS.length} · <span className="font-medium text-foreground">{STEPS[step - 1]}</span>
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2" aria-hidden>
        {STEPS.map((s, i) => (
          <span key={s} className={cn("h-1.5 rounded-full", i < step ? "bg-brand-green" : "bg-muted")} />
        ))}
      </div>
    </div>
  );
}

/** After a valid submission: the same screen whatever the backend did with it. */
function CheckYourEmail({ email }: { email: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Move focus here so screen-reader users hear that the form was sent.
  useEffect(() => heading.current?.focus(), []);

  return (
    <div className="space-y-5">
      <div className="flex gap-3 rounded-lg bg-brand-tint p-4 text-primary">
        <HugeiconsIcon icon={Mail01Icon} size={22} className="mt-0.5 shrink-0" />
        <div>
          <h2 ref={heading} tabIndex={-1} className="font-heading text-xl font-semibold outline-none">
            Check your email
          </h2>
          <p className="mt-1 text-sm">
            If this email can be registered, we have sent a confirmation link to <strong className="break-all">{email}</strong>. Open
            it to confirm your address, then sign in. The link works for 24 hours.
          </p>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        Nothing yet? Check your spam folder, or ask for a new link. If an email says we couldn&apos;t complete your registration,
        check your details and register again; if it keeps happening, contact us at the address in that email.
      </p>
      <ResendVerification email={email} />
    </div>
  );
}
