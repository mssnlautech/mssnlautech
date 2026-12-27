import Link from "next/link";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** What an organizer page shows a signed-in account the backend turned away (403). */
export function AccessNeeded({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto min-h-dvh max-w-3xl px-4 py-12 sm:px-8">
      <div className="rounded-2xl bg-card p-8 shadow-sm ring-1 ring-foreground/10">
        <h1 className="font-heading text-2xl font-semibold text-primary">{title}</h1>
        <p className="mt-3 text-muted-foreground">{children}</p>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <SignOutButton className={cn(buttonVariants({ variant: "outline" }))} />
          <Link href="/" className="text-sm font-medium text-primary hover:underline">
            Return to the home page
          </Link>
        </div>
      </div>
    </main>
  );
}
