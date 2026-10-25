"use client";

import { FormNotice, TextField } from "@/components/auth/form-fields";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api/client";
import { failureState, formValues, invalidState } from "@/lib/auth/form-state";
import { emailOnlySchema } from "@/lib/auth/schemas";
import { useFormSubmit } from "@/lib/auth/use-form-submit";

/** The backend gives this answer whether or not the address has an account, and so do we. */
const SENT = "If that address has an unconfirmed account, we have sent a new confirmation link. It works for 24 hours.";

/**
 * "Send a new confirmation link" (POST /api/auth/send-verification-email). With `email` it is a
 * single button for an address we already have; without, a small form asks for it.
 */
export function ResendVerification({ email, label = "Send a new confirmation link" }: { email?: string; label?: string }) {
  const { state, pending, run } = useFormSubmit();

  const send = (address: string) =>
    run(async () => {
      const result = await apiRequest("/api/auth/send-verification-email", { method: "POST", body: { email: address } });
      return result.ok ? { status: "success", message: SENT } : failureState(result.error);
    });

  if (email) {
    return (
      <div className="space-y-3">
        <Button type="button" variant="outline" size="lg" disabled={pending} onClick={() => send(email)} className="h-10 px-4">
          {pending ? "Sending…" : label}
        </Button>
        <FormNotice state={state} />
      </div>
    );
  }

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = emailOnlySchema.safeParse(formValues(event.currentTarget));
        if (!parsed.success) return void run(async () => invalidState(parsed.error));
        void send(parsed.data.email);
      }}
    >
      <FormNotice state={state} />
      <TextField name="email" label="Email" state={state} type="email" inputMode="email" autoComplete="email" required />
      <Button type="submit" variant="outline" size="lg" disabled={pending} className="h-11 w-full text-base">
        {pending ? "Sending…" : label}
      </Button>
    </form>
  );
}
