"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signIn } from "@/app/(auth)/actions";
import { FormNotice, PasswordField, TextField } from "@/components/auth/form-fields";
import { Button } from "@/components/ui/button";
import { SCHOOL_EMAIL_DOMAIN, schoolEmailPattern } from "@/lib/auth/config";
import { initialFormState } from "@/lib/auth/form-state";

export function SignInForm() {
  const [state, action, pending] = useActionState(signIn, initialFormState);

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
      <div className="space-y-2">
        <PasswordField name="password" label="Password" state={state} autoComplete="current-password" required />
        <div className="text-right">
          <Link href="/forgot-password" className="text-sm font-medium text-primary hover:underline">
            Forgot password?
          </Link>
        </div>
      </div>
      <Button type="submit" size="lg" disabled={pending} className="h-11 w-full text-base">
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
