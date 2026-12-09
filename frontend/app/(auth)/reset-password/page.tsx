import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { DAWRAH_ORGANIZER_PATH } from "@/lib/auth/session";
import { features } from "@/lib/features";

export const metadata: Metadata = {
  title: "Set a new password",
  description: "Choose a new password for your MSSN LAUTECH account.",
  // The token in the address must never end up in a Referer header.
  referrer: "no-referrer",
};

/** Where the emailed reset link lands: /reset-password?token=... (valid 1 hour, single use). */
export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const { token } = await searchParams;
  const next = features.memberPortal ? "/portal" : DAWRAH_ORGANIZER_PATH;
  const nextQuery = `?next=${encodeURIComponent(next)}`;

  return (
    <>
      <h1 className="font-heading text-3xl font-semibold text-primary">Set a new password</h1>
      {typeof token === "string" && token.length > 0 && token.length <= 512 ? (
        <>
          <p className="mt-2 text-muted-foreground">Choose a new password. You&apos;ll be signed out everywhere and can sign in again with it.</p>
          <div className="mt-8">
            <ResetPasswordForm token={token} next={next} />
          </div>
        </>
      ) : (
        <p role="alert" className="mt-4 rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
          This reset link is incomplete. Open the link from the email again, or{" "}
          <Link href={`/forgot-password${nextQuery}`} className="font-medium underline">
            request a new one
          </Link>
          .
        </p>
      )}
      <p className="mt-8 text-center text-sm text-muted-foreground">
        <Link href={`/login${nextQuery}`} className="font-medium text-primary hover:underline">
          Back to sign in
        </Link>
      </p>
    </>
  );
}
