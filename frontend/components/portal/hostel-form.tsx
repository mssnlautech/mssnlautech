"use client";

import { useRouter } from "next/navigation";
import { FormNotice, SelectField, TextAreaField, TextField } from "@/components/auth/form-fields";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api/client";
import { failureState, formValues, invalidState } from "@/lib/auth/form-state";
import { useFormSubmit } from "@/lib/auth/use-form-submit";
import { budgetBands, moveInOptions, preferredAreas, roomTypes } from "@/lib/content/hostels";
import { hostelRequestSchema } from "@/lib/portal/schemas";

/** POST /api/hostel/requests. On success the page re-renders and shows the request's status. */
export function HostelRequestForm() {
  const router = useRouter();
  const { state, pending, run } = useFormSubmit();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    void run(async () => {
      const parsed = hostelRequestSchema.safeParse(values);
      if (!parsed.success) return { ...invalidState(parsed.error), values };
      const result = await apiRequest("/api/hostel/requests", { method: "POST", body: parsed.data });
      if (!result.ok) return { ...failureState(result.error), values };
      router.refresh();
      return { status: "success", message: "Request sent. Welfare will be in touch on WhatsApp." };
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <FormNotice state={state} />
      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField name="preferredArea" label="Preferred area" state={state} options={preferredAreas} required />
        <SelectField name="roomType" label="Room type" state={state} options={roomTypes} required />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField name="budget" label="Budget per session" state={state} options={budgetBands} required />
        <SelectField name="moveIn" label="When do you need it?" state={state} options={moveInOptions} required />
      </div>
      <TextField
        name="whatsapp"
        label="WhatsApp number"
        state={state}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="0803 123 4567"
        description="Welfare will send your options here."
        required
      />
      <TextAreaField
        name="notes"
        label="Anything else?"
        state={state}
        rows={3}
        maxLength={500}
        placeholder="e.g. close to the Engineering faculty, need a quiet place to study"
      />
      <Button type="submit" size="lg" disabled={pending} className="h-11 px-6 text-base">
        {pending ? "Sending…" : "Send request"}
      </Button>
    </form>
  );
}
