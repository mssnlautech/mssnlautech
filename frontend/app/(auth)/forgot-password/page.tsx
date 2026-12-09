import type { Metadata } from "next";
import Link from "next/link";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { DAWRAH_ORGANIZER_PATH, safeNextPath, safeOrganizerNextPath } from "@/lib/auth/session";
import { features } from "@/lib/features";

export const metadata: Metadata = {
  title: "Reset your password",
  description: "Get a link to reset your MSSN LAUTECH account password.",
};

export default async function ForgotPasswordPage({ searchParams }: PageProps<"/forgot-password">) {
  const params = await searchParams;
  const next = features.memberPortal ? safeNextPath(params.next) : safeOrganizerNextPath(params.next) ?? DAWRAH_ORGANIZER_PATH;
  const signInHref = `/login${next ? `?next=${encodeURIComponent(next)}` : ""}`;

  return (
    <>
      <h1 className="font-heading text-3xl font-semibold text-primary">Reset your password</h1>
      <p className="mt-2 text-muted-foreground">Enter the email you signed up with and we&apos;ll send you a link to set a new password.</p>
      <div className="mt-8">
        <ForgotPasswordForm />
      </div>
      <p className="mt-8 text-center text-sm text-muted-foreground">
        Remembered it?{" "}
        <Link href={signInHref} className="font-medium text-primary hover:underline">
          Back to sign in
        </Link>
      </p>
    </>
  );
}
