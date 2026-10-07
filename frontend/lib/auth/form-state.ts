/** Result returned by the auth server actions to their forms (via useActionState). */
export type FormState = {
  status: "idle" | "error" | "unavailable";
  message?: string;
  fieldErrors?: Partial<Record<string, string[]>>;
  /** Submitted values (never passwords) so fields keep their input after a submit. */
  values?: Record<string, string>;
};

export const initialFormState: FormState = { status: "idle" };
