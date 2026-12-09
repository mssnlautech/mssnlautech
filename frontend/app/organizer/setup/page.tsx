import type { Metadata } from "next";
import { FirstAdminSetup } from "@/components/auth/first-admin-setup";

export const metadata: Metadata = {
  title: "Initial administrator setup",
  robots: { index: false, follow: false },
};

export default function FirstAdminSetupPage() {
  return (
    <main className="mx-auto min-h-dvh max-w-2xl px-4 py-10 sm:px-8">
      <div className="rounded-2xl bg-card p-6 shadow-sm ring-1 ring-foreground/10 sm:p-8">
        <h1 className="font-heading text-2xl font-semibold text-primary">First administrator setup</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Create the first verified administrator account without turning on the general member portal.
        </p>
        <div className="mt-8">
          <FirstAdminSetup />
        </div>
      </div>
    </main>
  );
}
