import type { Metadata } from "next";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon, CheckmarkCircle02Icon } from "@hugeicons/core-free-icons";
import { PageHero } from "@/components/site/page-hero";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Where the link in the newsletter's confirmation email lands (NEWSLETTER_CONFIRM_REDIRECT_URL on
// the backend). It takes no parameters and calls nothing.
export const metadata: Metadata = {
  title: "You're subscribed",
  description: "Your subscription to the MSSN LAUTECH newsletter is confirmed.",
  robots: { index: false, follow: false },
};

export default function NewsletterConfirmedPage() {
  return (
    <>
      <PageHero eyebrow="Newsletter" title="You're subscribed. Jazakallahu khairan!" />
      <div className="mx-auto max-w-2xl px-4 py-14 sm:py-20">
        <div className="flex gap-3 rounded-xl bg-brand-tint p-6 text-primary">
          <HugeiconsIcon icon={CheckmarkCircle02Icon} size={24} className="mt-0.5 shrink-0" />
          <p className="text-lg leading-relaxed">
            Thank you for confirming. Programmes, events and MSSN Press updates will now come to your inbox. You can unsubscribe at
            any time.
          </p>
        </div>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/events" className={cn(buttonVariants({ size: "lg" }), "h-11 px-6 text-base")}>
            See upcoming events
            <HugeiconsIcon icon={ArrowRight01Icon} data-icon="inline-end" />
          </Link>
          <Link href="/press" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-11 px-6 text-base")}>
            Read MSSN Press
          </Link>
        </div>
      </div>
    </>
  );
}
