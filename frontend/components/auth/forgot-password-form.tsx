"use client";

import { useRef } from "react";
import { FormNotice, TextField } from "@/components/auth/form-fields";
import { Turnstile, type TurnstileHandle } from "@/components/auth/turnstile";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api/client";
import { failureState, formValues, invalidState } from "@/lib/auth/form-state";
import { emailOnlySchema } from "@/lib/auth/schemas";
import { useFormSubmit } from "@/lib/auth/use-form-submit";

/** Always this, whether or not the address has an account (backend/docs/auth-api.md). */
const SENT = "If that email has an account, we have sent a link to reset your password. It works for 1 hour.";

/** POST /api/auth/request-password-reset, with the Turnstile token in X-Turnstile-Token. */
export function ForgotPasswordForm() {
  const turnstile = useRef<TurnstileHandle>(null);
  const { state, pending, run } = useFormSubmit();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    void run(async () => {
      const parsed = emailOnlySchema.safeParse(values);
      if (!parsed.success) return invalidState(parsed.error);
      const token = turnstile.current?.token();
      if (!token) return { status: "error", message: "Please complete the security check, then try again." };
      const result = await apiRequest("/api/auth/request-password-reset", { method: "POST", body: parsed.data, turnstileToken: token });
      // Tokens are single use: a fresh check for the next attempt, whatever happened.
      turnstile.current?.reset();
      return result.ok ? { status: "success", message: SENT } : failureState(result.error);
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <FormNotice state={state} />
      <TextField name="email" label="Email" state={state} type="email" inputMode="email" autoComplete="email" required />
      <Turnstile ref={turnstile} action="password-reset" />
      <Button type="submit" size="lg" disabled={pending} className="h-11 w-full text-base">
        {pending ? "Sending…" : state.status === "success" ? "Send another link" : "Send reset link"}
      </Button>
    </form>
  );
}
