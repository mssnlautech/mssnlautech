"use client";

import { useRouter } from "next/navigation";
import { FormNotice, SelectField, TextAreaField, TextField } from "@/components/auth/form-fields";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api/client";
import { failureState, formValues, invalidState } from "@/lib/auth/form-state";
import { useFormSubmit } from "@/lib/auth/use-form-submit";
import { emergencyTypes } from "@/lib/content/welfare";
import { emergencyRequestSchema } from "@/lib/portal/schemas";

/** POST /api/emergency/requests. On success the page re-renders and shows the request's status. */
export function EmergencyRequestForm() {
  const router = useRouter();
  const { state, pending, run } = useFormSubmit();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    void run(async () => {
      const parsed = emergencyRequestSchema.safeParse(values);
      if (!parsed.success) return { ...invalidState(parsed.error), values };
      const result = await apiRequest("/api/emergency/requests", { method: "POST", body: parsed.data });
      if (!result.ok) return { ...failureState(result.error), values };
      router.refresh();
      return { status: "success", message: "Request sent. A Welfare officer will call you." };
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <FormNotice state={state} />
      <SelectField name="type" label="What do you need help with?" state={state} options={emergencyTypes} required />
      <TextAreaField
        name="details"
        label="Tell us what happened"
        state={state}
        rows={5}
        maxLength={2000}
        placeholder="What you need, and by when. Only the Welfare Directorate reads this."
        required
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          name="amountNaira"
          label="Amount needed (optional)"
          state={state}
          inputMode="numeric"
          placeholder="15000"
          description="In naira. Leave it empty if you're not asking for money."
        />
        <TextField
          name="phone"
          label="Phone number"
          state={state}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="0803 123 4567"
          description="A Welfare officer will call you on it."
          required
        />
      </div>
      <Button type="submit" size="lg" disabled={pending} className="h-11 px-6 text-base">
        {pending ? "Sending…" : "Send request"}
      </Button>
    </form>
  );
}
