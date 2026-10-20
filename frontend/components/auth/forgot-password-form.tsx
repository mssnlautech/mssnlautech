"use client";

import { useActionState } from "react";
import { requestPasswordReset } from "@/app/(auth)/actions";
import { FormNotice, TextField } from "@/components/auth/form-fields";
import { Button } from "@/components/ui/button";
import { SCHOOL_EMAIL_DOMAIN, schoolEmailPattern } from "@/lib/auth/config";
import { initialFormState } from "@/lib/auth/form-state";

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, initialFormState);

  return (
    <form action={action} className="space-y-5">
      <FormNotice state={state} />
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
        required
      />
      <Button type="submit" size="lg" disabled={pending} className="h-11 w-full text-base">
        {pending ? "Sending…" : "Send reset link"}
      </Button>
    </form>
  );
}
