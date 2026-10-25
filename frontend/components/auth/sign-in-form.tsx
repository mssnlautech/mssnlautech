"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormNotice, PasswordField, TextField } from "@/components/auth/form-fields";
import { ResendVerification } from "@/components/auth/resend-verification";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api/client";
import { failureState, formValues, invalidState } from "@/lib/auth/form-state";
import { signInSchema } from "@/lib/auth/schemas";
import { useFormSubmit } from "@/lib/auth/use-form-submit";

/** POST /api/auth/sign-in/email from the browser; the backend sets the session cookie. */
export function SignInForm({ next = "/portal" }: { next?: string }) {
  const router = useRouter();
  const { state, pending, run } = useFormSubmit();
  // The address the "resend link" button uses when the email is not confirmed yet.
  const [email, setEmail] = useState("");

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    void run(async () => {
      const parsed = signInSchema.safeParse(values);
      if (!parsed.success) return invalidState(parsed.error);
      const result = await apiRequest("/api/auth/sign-in/email", { method: "POST", body: parsed.data });
      if (result.ok) {
        router.replace(next);
        router.refresh();
        return { status: "success", message: "Signed in. Taking you to the portal…" };
      }
      setEmail(parsed.data.email);
      return failureState(result.error);
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <FormNotice state={state}>{state.code === "email_not_verified" && email && <ResendVerification email={email} />}</FormNotice>
      <TextField name="email" label="Email" state={state} type="email" inputMode="email" autoComplete="email" required />
      <div className="space-y-2">
        <PasswordField name="password" label="Password" state={state} autoComplete="current-password" required />
        <div className="text-right">
          <Link href="/forgot-password" className="text-sm font-medium text-primary hover:underline">
            Forgot password?
          </Link>
        </div>
      </div>
      <Button type="submit" size="lg" disabled={pending || state.status === "success"} className="h-11 w-full text-base">
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
