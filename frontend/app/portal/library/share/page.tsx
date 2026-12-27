import type { Metadata } from "next";
import Link from "next/link";
import { LibraryShareForm } from "@/components/portal/library-share-form";
import { PortalPageHeader } from "@/components/portal/page-header";
import { buttonVariants } from "@/components/ui/button";
import { requirePortalMember } from "@/lib/auth/session";
import { LIBRARY_PATH, LIBRARY_SHARE_PATH } from "@/lib/library";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Share a material" };

const guidelines = [
  "Your own notes, past questions, and slides or handouts your lecturer gave the class.",
  "Not whole textbooks or anything sold, and nothing with someone else's personal details.",
  "One course per upload. Photos should be clear, the right way up, and in page order.",
];

export default async function LibrarySharePage() {
  const member = await requirePortalMember(LIBRARY_SHARE_PATH);
  const back = (
    <Link href={LIBRARY_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
      Back to the library
    </Link>
  );

  if (member.verificationStatus !== "verified") {
    return (
      <>
        <PortalPageHeader title="Share a material">{back}</PortalPageHeader>
        <p className="rounded-xl bg-brand-tint p-6 text-primary">
          Sharing opens once an executive confirms your membership. Until then you can still download from the library.
        </p>
      </>
    );
  }

  return (
    <>
      <PortalPageHeader title="Share a material" description="Help other students study. A reviewer checks every file before it goes into the library.">
        {back}
      </PortalPageHeader>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <LibraryShareForm />
        <aside className="h-fit rounded-xl bg-brand-deep p-6 text-white">
          <h2 className="font-heading text-lg font-semibold text-brand-lime">What to share</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-white/85">
            {guidelines.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-white/70">Your first name and last initial are shown with what you share.</p>
        </aside>
      </div>
    </>
  );
}
