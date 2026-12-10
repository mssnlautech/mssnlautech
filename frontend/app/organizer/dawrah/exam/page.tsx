import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DawrahExamAdminClient, type DawrahExamAdminData } from "@/components/portal/dawrah-exam-admin";
import { SessionRefresh } from "@/components/portal/session-refresh";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { PortalPageHeader } from "@/components/portal/page-header";
import { buttonVariants } from "@/components/ui/button";
import { DAWRAH_ORGANIZER_EXAM_PATH, DAWRAH_ORGANIZER_PATH, redirectToLogin, requireMember } from "@/lib/auth/session";
import { backendGet } from "@/lib/backend";
import { dawrahExamPath } from "@/lib/content/dawrah";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Dawrah exam", robots: { index: false, follow: false } };

/**
 * Organisers' view of the Dawrah exam (CBT): settings, open/close, questions (one at a time or a
 * CSV), results and resets. The backend enforces DAWRAH_ADMIN_ROLES; anyone else is sent to the
 * attendance page, which explains how to get organizer access.
 */
export default async function DawrahOrganizerExamPage() {
  await requireMember(DAWRAH_ORGANIZER_EXAM_PATH);
  const res = await backendGet<DawrahExamAdminData>("/api/admin/dawrah/exam");
  if (!res.ok) {
    if (res.status === 401) return redirectToLogin(DAWRAH_ORGANIZER_EXAM_PATH);
    if (res.status === 403) redirect(DAWRAH_ORGANIZER_PATH);
    throw new Error("The member service is unavailable right now.");
  }

  return (
    <main className="mx-auto min-h-dvh max-w-7xl px-4 py-8 sm:px-8">
      <SessionRefresh />
      <PortalPageHeader title="Dawrah exam (CBT)" description="Set up the exam, add the questions, open it in the hall, and see the results.">
        <div className="flex flex-wrap gap-2">
          <Link href={DAWRAH_ORGANIZER_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
            Back to attendance
          </Link>
          <a href={dawrahExamPath} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
            Student exam page
          </a>
          <SignOutButton className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "h-10 px-4")} />
        </div>
      </PortalPageHeader>

      <section className="mb-8 rounded-xl bg-brand-tint p-5" aria-labelledby="exam-guide">
        <h2 id="exam-guide" className="font-heading text-lg font-semibold text-primary">
          Quick guide
        </h2>
        <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-muted-foreground">
          <li>Set the time limit, pass mark and an exam code, then save.</li>
          <li>Add the questions one at a time, or upload them from a spreadsheet (download the template below).</li>
          <li>In the hall, choose “Open exam” and announce the exam code. Only Gmails with Dawrah attendance can sit it.</li>
          <li>When everyone has finished, close the exam, then choose “Show correct answers to students”.</li>
        </ol>
      </section>

      <DawrahExamAdminClient initialData={res.data} />
    </main>
  );
}
