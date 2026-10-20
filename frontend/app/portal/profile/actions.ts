"use server";

import { invalid, keepValues } from "@/lib/auth/action-helpers";
import type { FormState } from "@/lib/auth/form-state";
import { changePasswordSchema, profileSchema } from "@/lib/auth/schemas";

// Validates on the server exactly as the real actions will. Nothing is saved until
// member accounts are connected (see the TODOs).

const NOT_LIVE = "Your changes are valid, but member accounts are not live yet, so nothing was saved.";

export async function updateProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = profileSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);
  // TODO(auth): update the signed-in member's record, then revalidatePath("/portal").
  return { status: "unavailable", message: NOT_LIVE, values: keepValues(formData) };
}

export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = changePasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);
  // TODO(auth): verify the current password, then store the new hash.
  return { status: "unavailable", message: NOT_LIVE };
}
