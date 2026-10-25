import type { z } from "zod";
import { flattenError } from "zod";
import type { ApiFailure } from "@/lib/api/client";

/** What a form shows after a submit: a notice at the top and messages under fields. */
export type FormState = {
  status: "idle" | "error" | "success" | "unavailable";
  message?: string;
  /** The backend's error code, for forms that react to a specific one (e.g. email_not_verified). */
  code?: string;
  fieldErrors?: Partial<Record<string, string[]>>;
  /** Initial values for fields (used by the profile form). Passwords are never kept. */
  values?: Record<string, string>;
};

export const initialFormState: FormState = { status: "idle" };

/** A failed API call, as form state. */
export function failureState(error: ApiFailure): FormState {
  return { status: "error", message: error.message, code: error.code, fieldErrors: error.fieldErrors };
}

/** Input that failed the client-side check. */
export function invalidState(error: z.ZodError): FormState {
  return { status: "error", message: "Please fix the highlighted fields.", fieldErrors: flattenError(error).fieldErrors as FormState["fieldErrors"] };
}

/** A form's fields as plain strings (files and repeated names are not used by these forms). */
export function formValues(form: HTMLFormElement): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of new FormData(form)) if (typeof value === "string") out[key] = value;
  return out;
}

/** Moves field errors from the backend's field name to the form's (e.g. newPassword -> password). */
export function renameField(state: FormState, from: string, to: string): FormState {
  const errors = state.fieldErrors?.[from];
  if (!errors) return state;
  const { [from]: _moved, ...rest } = state.fieldErrors ?? {};
  void _moved;
  return { ...state, fieldErrors: { ...rest, [to]: errors } };
}
