"use client";

import { ChoiceField, FormNotice, PasswordField, SelectField, TextField } from "@/components/auth/form-fields";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api/client";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/auth/config";
import { failureState, formValues, invalidState, renameField, type FormState } from "@/lib/auth/form-state";
import { changePasswordSchema } from "@/lib/auth/schemas";
import { useFormSubmit } from "@/lib/auth/use-form-submit";
import { faculties, genders, levels, residentialAreas } from "@/lib/content/academics";
import type { Member } from "@/lib/portal/data";

/**
 * The member's details. TODO(backend): there is no route to update a profile yet
 * (backend/docs/auth-api.md lists none), so the fields are shown but locked. When one exists,
 * submit them with apiRequest like the password form below.
 */
export function ProfileForm({ member }: { member: Member }) {
  const state: FormState = {
    status: "unavailable",
    message: "Editing your details online isn't available yet. To correct something, contact the General Secretary.",
    values: {
      fullName: member.fullName,
      faculty: member.faculty,
      department: member.department,
      level: member.level,
      gender: member.gender,
      residentialArea: member.residentialArea,
    },
  };

  return (
    <div className="space-y-5">
      <FormNotice state={state} />
      <fieldset disabled className="space-y-5 opacity-80">
        <legend className="sr-only">Your details (read only)</legend>
        <TextField name="fullName" label="Full name" state={state} autoComplete="name" />
        <SelectField name="faculty" label="Faculty" state={state} options={faculties} />
        <TextField name="department" label="Department" state={state} />
        <div className="grid gap-5 sm:grid-cols-2">
          <SelectField name="level" label="Level" state={state} options={levels.map((l) => ({ value: l, label: `${l} Level` }))} />
          <SelectField name="residentialArea" label="Where you live" state={state} options={residentialAreas} />
        </div>
        <ChoiceField name="gender" label="I am a" state={state} options={genders} />
      </fieldset>
    </div>
  );
}

/** POST /api/auth/change-password. Other sessions are signed out; this one stays (with a fresh cookie). */
export function ChangePasswordForm() {
  const { state, pending, run } = useFormSubmit();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = formValues(form);
    void run(async () => {
      const parsed = changePasswordSchema.safeParse(values);
      if (!parsed.success) return invalidState(parsed.error);
      const result = await apiRequest("/api/auth/change-password", {
        method: "POST",
        body: { currentPassword: parsed.data.currentPassword, newPassword: parsed.data.password },
      });
      if (!result.ok) {
        // A wrong current password belongs under that field.
        const state = renameField(failureState(result.error), "newPassword", "password");
        return result.error.code === "invalid_password" ? { ...state, fieldErrors: { currentPassword: [result.error.message] } } : state;
      }
      form.reset();
      return { status: "success", message: "Password updated. You've been signed out on your other devices." };
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <FormNotice state={state} />
      <PasswordField name="currentPassword" label="Current password" state={state} autoComplete="current-password" required />
      <PasswordField
        name="password"
        label="New password"
        state={state}
        autoComplete="new-password"
        minLength={PASSWORD_MIN_LENGTH}
        maxLength={PASSWORD_MAX_LENGTH}
        description={`At least ${PASSWORD_MIN_LENGTH} characters.`}
        required
      />
      <PasswordField name="confirmPassword" label="Confirm new password" state={state} autoComplete="new-password" required />
      <Button type="submit" variant="outline" size="lg" disabled={pending} className="h-11 px-6 text-base">
        {pending ? "Updating…" : "Update password"}
      </Button>
    </form>
  );
}

/** POST /api/auth/sign-out-all: ends every session of the account, this one included. */
export function SignOutEverywhere() {
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">Signed in on a shared or lost device? End every session, including this one.</p>
      <SignOutButton
        everywhere
        className="inline-flex h-10 items-center rounded-lg border border-input px-4 text-sm font-medium text-destructive hover:bg-destructive/10 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        Sign out of all devices
      </SignOutButton>
    </div>
  );
}
