import "server-only";
import { z } from "zod";
import type { FormState } from "@/lib/auth/form-state";

/** Form values to send back so fields keep their input. Passwords are never echoed. */
export function keepValues(formData: FormData) {
  const values: Record<string, string> = {};
  for (const [key, value] of formData) {
    if (typeof value === "string" && !key.toLowerCase().includes("password") && !key.startsWith("$")) {
      values[key] = value;
    }
  }
  return values;
}

/** Standard response for input that failed validation. */
export function invalid(error: z.ZodError, formData: FormData): FormState {
  return {
    status: "error",
    message: "Please fix the highlighted fields.",
    fieldErrors: z.flattenError(error).fieldErrors,
    values: keepValues(formData),
  };
}
