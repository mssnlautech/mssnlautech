import type { Metadata } from "next";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon, BubbleChatIcon, SquareLock02Icon } from "@hugeicons/core-free-icons";
import { AwaitingConfirmation } from "@/components/portal/awaiting-confirmation";
import { NewThreadForm } from "@/components/portal/counseling-forms";
import { PortalPageHeader } from "@/components/portal/page-header";
import { Badge } from "@/components/ui/badge";
import { requirePortalMember } from "@/lib/auth/session";
import { counselingPrivacy, counselingTopicLabel, crisisNote } from "@/lib/content/welfare";
import { formatDate } from "@/lib/format";
import { getCounselingThreads } from "@/lib/portal/data";

export const metadata: Metadata = { title: "Counseling" };

const card = "rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 sm:p-6";

const statusBadge = {
  open: { label: "Waiting for Welfare", className: "bg-muted text-muted-foreground" },
  responded: { label: "New reply", className: "bg-brand-tint text-primary" },
  closed: { label: "Closed", className: "bg-muted text-muted-foreground" },
} as const;

export default async function CounselingPage() {
  const member = await requirePortalMember("/portal/counseling");
  const threads = await getCounselingThreads();

  return (
    <>
      <PortalPageHeader
        title="Counseling"
        description="Talk to the Welfare Directorate about anything weighing on you. It's anonymous: your name never travels with your words."
      />

      <div role="note" className="mb-6 flex gap-3 rounded-xl bg-brand-tint p-4 text-sm text-primary">
        <HugeiconsIcon icon={SquareLock02Icon} size={20} className="shrink-0" />
        <p>{crisisNote}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.6fr)]">
        <div className="min-w-0 space-y-6">
          {threads.length > 0 && (
            <section aria-labelledby="threads-heading" className={card}>
              <h2 id="threads-heading" className="font-heading text-lg font-semibold text-primary">
                Your conversations
              </h2>
              <ul className="mt-4 divide-y divide-border">
                {threads.map((t) => {
                  const badge = statusBadge[t.status];
                  return (
                    <li key={t.reference} className="relative flex items-center gap-3 py-4 first:pt-0 last:pb-0">
                      <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-tint text-primary">
                        <HugeiconsIcon icon={BubbleChatIcon} size={20} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/portal/counseling/${t.reference}`}
                          className="font-medium text-primary after:absolute after:inset-0 hover:underline focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
                        >
                          {counselingTopicLabel(t.topic)}
                        </Link>
                        <p className="truncate text-sm text-muted-foreground">{t.messages.at(-1)?.text}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {formatDate(t.updatedAt)} · {t.reference}
                        </p>
                      </div>
                      <Badge className={badge.className}>{badge.label}</Badge>
                      <HugeiconsIcon icon={ArrowRight01Icon} size={18} className="shrink-0 text-muted-foreground" />
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section aria-labelledby="new-heading" className={card}>
            <h2 id="new-heading" className="font-heading text-lg font-semibold text-primary">
              {threads.length > 0 ? "Start another conversation" : "Start a conversation"}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">A Welfare officer reads it and replies here, with a counselor&apos;s guidance where it helps.</p>
            <div className="mt-6">
              {member.verificationStatus === "verified" ? (
                <NewThreadForm />
              ) : (
                <AwaitingConfirmation>You can start a conversation once an executive confirms your matric number.</AwaitingConfirmation>
              )}
            </div>
          </section>
        </div>

        <section aria-labelledby="privacy-heading" className="h-fit rounded-xl bg-brand-deep p-5 text-white sm:p-6">
          <h2 id="privacy-heading" className="flex items-center gap-2 font-heading text-lg font-semibold">
            <HugeiconsIcon icon={SquareLock02Icon} size={20} />
            How private is this?
          </h2>
          <ul className="mt-4 space-y-3 text-sm text-white/85">
            {counselingPrivacy.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
