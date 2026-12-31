import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";
import { AwaitingConfirmation } from "@/components/portal/awaiting-confirmation";
import { ThreadReplyForm } from "@/components/portal/counseling-forms";
import { Badge } from "@/components/ui/badge";
import { requirePortalMember } from "@/lib/auth/session";
import { counselingTopicLabel } from "@/lib/content/welfare";
import { formatDateTime } from "@/lib/format";
import { getCounselingThread } from "@/lib/portal/data";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Counseling" };

const card = "rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 sm:p-6";

export default async function CounselingThreadPage({ params }: PageProps<"/portal/counseling/[reference]">) {
  const { reference } = await params;
  const member = await requirePortalMember("/portal/counseling");
  const thread = await getCounselingThread(reference);
  if (!thread) notFound();
  const closed = thread.status === "closed";

  return (
    <>
      <Link href="/portal/counseling" className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-primary">
        <HugeiconsIcon icon={ArrowLeft01Icon} size={16} />
        Counseling
      </Link>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="font-heading text-2xl font-semibold text-primary sm:text-3xl">{counselingTopicLabel(thread.topic)}</h1>
        {closed && <Badge className="bg-muted text-muted-foreground">Closed</Badge>}
      </div>
      <p className="-mt-4 mb-6 text-sm text-muted-foreground">
        {thread.reference} · opened {formatDateTime(thread.openedAt)} · anonymous
      </p>

      <div className="space-y-6 lg:max-w-3xl">
        <section aria-label="Conversation" className={card}>
          <ol className="space-y-4">
            {thread.messages.map((m, i) => (
              <li key={i} className={cn("max-w-[85%] rounded-xl p-4 text-sm", m.from === "member" ? "ml-auto bg-brand-tint text-brand-deep" : "bg-muted")}>
                <p className="mb-1 text-xs text-muted-foreground">
                  {m.from === "member" ? "You" : "Welfare Directorate"} · {formatDateTime(m.at)}
                </p>
                <p className="wrap-anywhere whitespace-pre-line" dir="auto">
                  {m.text}
                </p>
              </li>
            ))}
          </ol>
          {thread.status === "open" && (
            <p className="mt-4 text-xs text-muted-foreground">Waiting for the Welfare Directorate. Replies appear here; we don&apos;t email you about them.</p>
          )}
        </section>

        <section aria-label="Reply" className={card}>
          {member.verificationStatus === "verified" ? (
            <ThreadReplyForm reference={thread.reference} closed={closed} />
          ) : (
            <AwaitingConfirmation>You can write back once an executive confirms your matric number.</AwaitingConfirmation>
          )}
        </section>
      </div>
    </>
  );
}
