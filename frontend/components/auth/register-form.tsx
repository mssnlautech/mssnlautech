"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { register } from "@/app/(auth)/actions";
import { ChoiceField, FormNotice, PasswordField, SelectField, TextField } from "@/components/auth/form-fields";
import { Button } from "@/components/ui/button";
import { PASSWORD_MIN_LENGTH, SCHOOL_EMAIL_DOMAIN, schoolEmailPattern } from "@/lib/auth/config";
import { initialFormState, type FormState } from "@/lib/auth/form-state";
import { registerStepOneFields } from "@/lib/auth/schemas";
import { faculties, genders, levels, residentialAreas } from "@/lib/content/academics";
import { cn } from "@/lib/utils";

const STEPS = ["Your account", "Student details"] as const;

function hasStepOneErrors(state: FormState) {
  return registerStepOneFields.some((f) => state.fieldErrors?.[f]);
}

export function RegisterForm() {
  const [state, action, pending] = useActionState(register, initialFormState);
  const [step, setStep] = useState<1 | 2>(1);
  const stepOneRef = useRef<HTMLFieldSetElement>(null);
  const stepTwoRef = useRef<HTMLFieldSetElement>(null);

  // When the server rejects a step-1 field, take the member back to that step.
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
  // submission; each step is checked here instead. Submitting through startTransition also
  // skips React's automatic form reset, so passwords survive a server error.
  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 1) return continueToStepTwo();
    if (!stepTwoRef.current || !reportFirstInvalid(stepTwoRef.current)) return;
    const formData = new FormData(event.currentTarget);
    startTransition(() => action(formData));
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      <StepIndicator step={step} />
      <FormNotice state={state} />

      <fieldset ref={stepOneRef} hidden={step !== 1} className="space-y-5">
        <legend className="sr-only">{STEPS[0]}</legend>
        <TextField name="fullName" label="Full name" state={state} autoComplete="name" required minLength={3} />
        <TextField
          name="email"
          label="School email"
          state={state}
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder={`yourname@${SCHOOL_EMAIL_DOMAIN}`}
          pattern={schoolEmailPattern}
          title={`Use your school email (ending in ${SCHOOL_EMAIL_DOMAIN}).`}
          description="You'll use this to sign in."
          required
        />
        <PasswordField
          name="password"
          label="Password"
          state={state}
          autoComplete="new-password"
          minLength={PASSWORD_MIN_LENGTH}
          description={`At least ${PASSWORD_MIN_LENGTH} characters.`}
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
