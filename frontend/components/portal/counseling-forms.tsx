"use client";

import { useRouter } from "next/navigation";
import { ChoiceField, FormNotice, SelectField, TextAreaField } from "@/components/auth/form-fields";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api/client";
import { failureState, formValues, invalidState } from "@/lib/auth/form-state";
import { useFormSubmit } from "@/lib/auth/use-form-submit";
import { counselingTopics } from "@/lib/content/welfare";
import { counselingMessageSchema, counselingThreadSchema } from "@/lib/portal/schemas";

/** POST /api/counseling/threads, then straight to the new conversation. */
export function NewThreadForm() {
  const router = useRouter();
  const { state, pending, run } = useFormSubmit();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    void run(async () => {
      const parsed = counselingThreadSchema.safeParse(values);
      if (!parsed.success) return { ...invalidState(parsed.error), values };
      const result = await apiRequest<{ thread: { reference: string } }>("/api/counseling/threads", { method: "POST", body: parsed.data });
      if (!result.ok) return { ...failureState(result.error), values };
      router.push(`/portal/counseling/${result.data.thread.reference}`);
      router.refresh();
      return { status: "success", message: "Sent. Welfare will reply here." };
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <FormNotice state={state} />
      <SelectField name="topic" label="What's it about?" state={state} options={counselingTopics} required />
      <ChoiceField
        name="counselorPreference"
        label="Who would you rather talk to?"
        state={state}
        options={[
          { value: "", label: "No preference" },
          { value: "sister", label: "A sister" },
          { value: "brother", label: "A brother" },
        ]}
      />
      <TextAreaField
        name="message"
        label="Your message"
        state={state}
        rows={5}
        maxLength={3000}
        placeholder="Take your time. Nobody will see your name."
        required
      />
      <Button type="submit" size="lg" disabled={pending} className="h-11 px-6 text-base">
        {pending ? "Sending…" : "Start the conversation"}
      </Button>
    </form>
  );
}

/** POST /api/counseling/threads/:reference/messages. Writing to a closed thread reopens it. */
export function ThreadReplyForm({ reference, closed }: { reference: string; closed: boolean }) {
  const router = useRouter();
  const { state, pending, run } = useFormSubmit();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = formValues(form);
    void run(async () => {
      const parsed = counselingMessageSchema.safeParse(values);
      if (!parsed.success) return { ...invalidState(parsed.error), values };
      const result = await apiRequest(`/api/counseling/threads/${encodeURIComponent(reference)}/messages`, { method: "POST", body: parsed.data });
      if (!result.ok) return { ...failureState(result.error), values };
      form.reset();
      router.refresh();
      return { status: "success", message: "Sent." };
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormNotice state={state} />
      <TextAreaField
        name="text"
        label={closed ? "Write back to reopen this conversation" : "Write back"}
        state={state}
        rows={4}
        maxLength={3000}
        placeholder="Your reply…"
        required
      />
      <Button type="submit" size="lg" disabled={pending} className="h-11 px-6 text-base">
        {pending ? "Sending…" : "Send"}
      </Button>
    </form>
  );
}
