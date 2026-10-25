import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/auth/register-form";
import { getCurrentMember } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Create an account",
  description: "Join the MSSN LAUTECH member portal.",
};

export default async function RegisterPage() {
  if ((await getCurrentMember()).status === "signed-in") redirect("/portal");
  return (
    <>
      <h1 className="font-heading text-3xl font-semibold text-primary">Create your account</h1>
      <p className="mt-2 text-muted-foreground">Join the member portal. It takes about two minutes.</p>
      <div className="mt-8">
        <RegisterForm />
      </div>
      <p className="mt-8 text-center text-sm text-muted-foreground">
        Already a member?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
