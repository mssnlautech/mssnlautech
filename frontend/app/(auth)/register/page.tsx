import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/auth/register-form";
import { ORGANIZER_HOME_PATH, getCurrentMember } from "@/lib/auth/session";
import { features } from "@/lib/features";

export const metadata: Metadata = {
  title: "Create an account",
  description: "Join the MSSN LAUTECH member portal.",
};

export default async function RegisterPage() {
  if ((await getCurrentMember()).status === "signed-in") redirect(features.memberPortal ? "/portal" : ORGANIZER_HOME_PATH);
  return (
    <>
      <h1 className="font-heading text-3xl font-semibold text-primary">Create your account</h1>
      {features.memberPortal ? (
        <p className="mt-2 text-muted-foreground">Join the member portal. It takes about two minutes.</p>
      ) : (
        <p className="mt-2 text-muted-foreground">
          For organizers (Dawrah, and the Golden Ink editor-in-chief). After you confirm your email, ask a super administrator to give
          your account access; until then, signing in shows nothing.
        </p>
      )}
      <div className="mt-8">
        <RegisterForm />
      </div>
      <p className="mt-8 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
