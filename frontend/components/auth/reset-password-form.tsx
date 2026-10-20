"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormNotice, PasswordField } from "@/components/auth/form-fields";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api/client";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/auth/config";
import { failureState, formValues, invalidState, type FormState } from "@/lib/auth/form-state";
import { resetPasswordSchema } from "@/lib/auth/schemas";
import { useFormSubmit } from "@/lib/auth/use-form-submit";

/** The backend calls the field newPassword; the form calls it password. */
function renameNewPassword(state: FormState): FormState {
  const { newPassword, ...rest } = state.fieldErrors ?? {};
  return newPassword ? { ...state, fieldErrors: { ...rest, password: newPassword } } : state;
}

/** POST /api/auth/reset-password with the token from the emailed link. Every session is signed out on success. */
export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const { state, pending, run } = useFormSubmit();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    void run(async () => {
      const parsed = resetPasswordSchema.safeParse(values);
      if (!parsed.success) return invalidState(parsed.error);
      const result = await apiRequest("/api/auth/reset-password", { method: "POST", body: { token, newPassword: parsed.data.password } });
      if (result.ok) {
        router.replace("/login?reset=1");
        return { status: "success", message: "Password changed. Taking you to sign in…" };
      }
      return renameNewPassword(failureState(result.error));
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <FormNotice state={state}>
        {state.code === "invalid_token" && (
          <p>
            <Link href="/forgot-password" className="font-medium underline">
              Request a new reset link
            </Link>
          </p>
        )}
      </FormNotice>
      <PasswordField
        name="password"
        label="New password"
        state={state}
        autoComplete="new-password"
        minLength={PASSWORD_MIN_LENGTH}
        maxLength={PASSWORD_MAX_LENGTH}
        description={`At least ${PASSWORD_MIN_LENGTH} characters.`}
        required
      />
      <PasswordField name="confirmPassword" label="Confirm new password" state={state} autoComplete="new-password" required />
      <Button type="submit" size="lg" disabled={pending || state.status === "success"} className="h-11 w-full text-base">
        {pending ? "Saving…" : "Set new password"}
      </Button>
    </form>
  );
}
