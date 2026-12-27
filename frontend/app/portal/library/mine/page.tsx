import type { Metadata } from "next";
import Link from "next/link";
import { LibraryMyUploads } from "@/components/portal/library-my-uploads";
import { PortalPageHeader } from "@/components/portal/page-header";
import { buttonVariants } from "@/components/ui/button";
import { redirectToLogin, requirePortalMember } from "@/lib/auth/session";
import { backendGet } from "@/lib/backend";
import { LIBRARY_MINE_PATH, LIBRARY_PATH, LIBRARY_SHARE_PATH, type MyMaterial } from "@/lib/library";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "My uploads" };

export default async function LibraryMinePage() {
  const member = await requirePortalMember(LIBRARY_MINE_PATH);
  const res = await backendGet<{ materials: MyMaterial[] }>("/api/library/me/materials");
  if (res.status === 401) return redirectToLogin(LIBRARY_MINE_PATH);
  if (!res.ok) throw new Error("The library is unavailable right now.");
  const verified = member.verificationStatus === "verified";

  return (
    <>
      <PortalPageHeader title="My uploads" description="What you've shared, and where each one is in review.">
        <div className="flex flex-wrap gap-2">
          {verified && (
            <Link href={LIBRARY_SHARE_PATH} className={cn(buttonVariants({ size: "lg" }), "h-10 px-4")}>
              Share a material
            </Link>
          )}
          <Link href={LIBRARY_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
            Back to the library
          </Link>
        </div>
      </PortalPageHeader>
      <LibraryMyUploads initial={res.data.materials} canShare={verified} />
    </>
  );
}
