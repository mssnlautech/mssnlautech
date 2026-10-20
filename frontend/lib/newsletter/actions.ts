"use server";

import { z } from "zod";
import { newsletterConfig } from "@/lib/newsletter/config";

// Newsletter signups go to a Brevo contact list. Set BREVO_API_KEY and BREVO_LIST_ID
// (see lib/newsletter/config.ts); until both are set the footer form shows "Coming soon".

export type NewsletterState = {
  status: "idle" | "success" | "error";
  message?: string;
  email?: string;
};

const emailSchema = z.email("Enter a valid email address.").max(254);

export async function subscribeToNewsletter(_prev: NewsletterState, formData: FormData): Promise<NewsletterState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0].message, email };

  const config = newsletterConfig();
  if (!config) return { status: "error", message: "Newsletter signup isn't open yet. Please check back soon.", email };

  try {
    // updateEnabled: re-subscribing an existing contact succeeds instead of erroring,
    // so the form never reveals whether an address is already on the list.
    const res = await fetch("https://api.brevo.com/v3/contacts", {
      method: "POST",
      headers: { "api-key": config.apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ email: parsed.data, listIds: [config.listId], updateEnabled: true }),
      cache: "no-store",
    });
    if (!res.ok) {
      console.error("Newsletter signup failed", res.status, await res.text());
      return { status: "error", message: "We couldn't sign you up just now. Please try again later.", email };
    }
  } catch (err) {
    console.error("Newsletter signup failed", err);
    return { status: "error", message: "We couldn't sign you up just now. Please try again later.", email };
  }

  return { status: "success", message: "Jazakallahu khairan! You're on the list." };
}
