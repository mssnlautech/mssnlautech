import type { Metadata } from "next";
import { HugeiconsIcon } from "@hugeicons/react";
import { LockIcon } from "@hugeicons/core-free-icons";
import { PortalPageHeader } from "@/components/portal/page-header";
import { ChangePasswordForm, ProfileForm, SignOutEverywhere } from "@/components/portal/profile-forms";
import { requireMember } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const member = await requireMember("/portal/profile");

  return (
    <>
      <PortalPageHeader title="Profile" description="Keep your details up to date so events, tutorials and welfare reach you." />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
        <section aria-labelledby="details-heading" className="rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 sm:p-6">
          <h2 id="details-heading" className="font-heading text-lg font-semibold text-primary">
            Your details
          </h2>

          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            {/* TODO(backend): GET /api/me returns no email address, so it can't be shown here yet. */}
            {[
              ["Matric number", member.matricNumber],
              ["Membership", member.verificationStatus === "verified" ? "Confirmed" : "Awaiting confirmation"],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-muted p-3">
                <dt className="flex items-center gap-1 text-xs text-muted-foreground">
                  <HugeiconsIcon icon={LockIcon} size={12} />
                  {label}
                </dt>
                <dd className="mt-0.5 truncate font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-xs text-muted-foreground">To change your matric number, contact the General Secretary.</p>

          <div className="mt-6">
            <ProfileForm member={member} />
          </div>
        </section>

        <section aria-labelledby="password-heading" className="self-start rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 sm:p-6">
          <h2 id="password-heading" className="font-heading text-lg font-semibold text-primary">
            Change password
          </h2>
          <div className="mt-4">
            <ChangePasswordForm />
          </div>
          <div className="mt-8 border-t border-border pt-6">
            <SignOutEverywhere />
          </div>
        </section>
      </div>
    </>
  );
}
