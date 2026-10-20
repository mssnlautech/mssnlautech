import type { Metadata } from "next";
import Link from "next/link";
import { SignInForm } from "@/components/auth/sign-in-form";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to the MSSN LAUTECH member portal.",
};

export default function LoginPage() {
  return (
    <>
      <h1 className="font-heading text-3xl font-semibold text-primary">Welcome back</h1>
      <p className="mt-2 text-muted-foreground">Sign in to your member portal with your school email.</p>
      <div className="mt-8">
        <SignInForm />
      </div>
      <p className="mt-8 text-center text-sm text-muted-foreground">
        New here?{" "}
        <Link href="/register" className="font-medium text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </>
  );
}
