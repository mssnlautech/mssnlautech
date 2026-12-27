import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { PortalPageHeader } from "@/components/portal/page-header";
import { SessionRefresh } from "@/components/portal/session-refresh";
import { buttonVariants } from "@/components/ui/button";
import { organizerHomeFor } from "@/lib/auth/organizer-tools";
import { ORGANIZER_HOME_PATH, requireMember } from "@/lib/auth/session";
import { features } from "@/lib/features";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Organizer tools", robots: { index: false, follow: false } };

/**
 * Where organizers land after signing in while the member portal is off. Someone with access to
 * one tool goes straight to it (a portal tester, to the portal); someone with several picks one
 * here. The roles only choose the links: each page asks the backend, which decides.
 */
export default async function OrganizerHomePage() {
  const member = await requireMember(ORGANIZER_HOME_PATH);
  const tools = organizerHomeFor(member.roles, features.memberPortal);
  if (tools.length === 1) redirect(tools[0]!.href);

  if (tools.length === 0) {
    return (
      <main className="mx-auto min-h-dvh max-w-3xl px-4 py-12 sm:px-8">
        <div className="rounded-2xl bg-card p-8 shadow-sm ring-1 ring-foreground/10">
          <h1 className="font-heading text-2xl font-semibold text-primary">Organizer access needed</h1>
          <p className="mt-3 text-muted-foreground">
            This account doesn&apos;t have access to any organizer tools yet. Ask a super administrator to give your account access to
            the Dawrah dashboard, the Golden Ink submissions, the library review queue, the dues ledger, the CBT tests or ticket
            check-in, then sign in again.
          </p>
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

  return (
    <main className="mx-auto min-h-dvh max-w-5xl px-4 py-8 sm:px-8">
      <SessionRefresh />
      <PortalPageHeader title="Organizer tools" description={`Signed in as ${member.fullName}. Choose what you want to manage.`}>
        <SignOutButton className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "h-10 px-4")} />
      </PortalPageHeader>

      <ul className="grid gap-4 sm:grid-cols-2">
        {tools.map((tool) => (
          <li key={tool.href}>
            <Link
              href={tool.href}
              className="block h-full rounded-xl bg-card p-6 ring-1 ring-foreground/10 transition-colors hover:bg-brand-tint focus-visible:outline-2 focus-visible:outline-primary"
            >
              <h2 className="font-heading text-lg font-semibold text-primary">{tool.title}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{tool.description}</p>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
