"use client";

import { useActionState } from "react";
import { changePassword, updateProfile } from "@/app/portal/profile/actions";
import { ChoiceField, FormNotice, PasswordField, SelectField, TextField } from "@/components/auth/form-fields";
import { Button } from "@/components/ui/button";
import { PASSWORD_MIN_LENGTH } from "@/lib/auth/config";
import { initialFormState, type FormState } from "@/lib/auth/form-state";
import { faculties, genders, levels, residentialAreas } from "@/lib/content/academics";
import type { Member } from "@/lib/portal/data";

export function ProfileForm({ member }: { member: Member }) {
  // Start from the member's saved details; after a submit, show what they typed.
  const initial: FormState = {
    status: "idle",
    values: {
      fullName: member.fullName,
      faculty: member.faculty,
      department: member.department,
      level: member.level,
      gender: member.gender,
      residentialArea: member.residentialArea,
    },
  };
  const [state, action, pending] = useActionState(updateProfile, initial);

  return (
    <form action={action} className="space-y-5">
      <FormNotice state={state} />
      <TextField name="fullName" label="Full name" state={state} autoComplete="name" required minLength={3} />
      <SelectField name="faculty" label="Faculty" state={state} options={faculties} required />
      <TextField name="department" label="Department" state={state} required minLength={2} />
      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField name="level" label="Level" state={state} options={levels.map((l) => ({ value: l, label: `${l} Level` }))} required />
        <SelectField name="residentialArea" label="Where you live" state={state} options={residentialAreas} required />
      </div>
      <ChoiceField name="gender" label="I am a" state={state} options={genders} required />
      <Button type="submit" size="lg" disabled={pending} className="h-11 px-6 text-base">
        {pending ? "Saving…" : "Save changes"}
      </Button>
    </form>
  );
}

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changePassword, initialFormState);

  return (
    <form action={action} className="space-y-5">
      <FormNotice state={state} />
      <PasswordField name="currentPassword" label="Current password" state={state} autoComplete="current-password" required />
      <PasswordField
        name="password"
        label="New password"
        state={state}
        autoComplete="new-password"
        minLength={PASSWORD_MIN_LENGTH}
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
