"use server";

import { z } from "zod";
import { forgotPasswordSchema, registerSchema, signInSchema } from "@/lib/auth/schemas";
import type { FormState } from "@/lib/auth/form-state";

// Member accounts are not connected yet: the auth provider and database are still
// to be chosen. These actions validate input on the server exactly as the real ones
// will, then report that accounts are not live. Replace each TODO when auth lands.

const NOT_LIVE = "Member accounts are not open yet. Your details are valid, but nothing has been saved. Please check back soon.";

/** Form values to send back so fields keep their input. Passwords are never echoed. */
function keepValues(formData: FormData) {
  const values: Record<string, string> = {};
  for (const [key, value] of formData) {
    if (typeof value === "string" && !key.toLowerCase().includes("password") && !key.startsWith("$")) {
      values[key] = value;
    }
  }
  return values;
}

function invalid(error: z.ZodError, formData: FormData): FormState {
  return {
    status: "error",
    message: "Please fix the highlighted fields.",
    fieldErrors: z.flattenError(error).fieldErrors,
    values: keepValues(formData),
  };
}

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = signInSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);

  // TODO(auth): verify credentials, create the session, then redirect("/portal").
  return { status: "unavailable", message: NOT_LIVE, values: keepValues(formData) };
}

export async function register(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = registerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);

  // TODO(auth): check the email and matric number are not already registered, create the
  // member with a hashed password, send email verification, then redirect("/portal").
  return { status: "unavailable", message: NOT_LIVE, values: keepValues(formData) };
}

export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = forgotPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);

  // TODO(auth): send a reset link. Always show the same message whether or not the
  // email exists, so the form cannot be used to discover members.
  return { status: "unavailable", message: NOT_LIVE, values: keepValues(formData) };
}
