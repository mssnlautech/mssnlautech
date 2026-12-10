import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { SecurityCheckIcon } from "@hugeicons/core-free-icons";
import { dawrahDataTerms } from "@/lib/content/dawrah";

/** Usage terms beneath the attendance and exam forms: what is collected, why, who sees it, and that it is not shared. */
export function DawrahDataTerms() {
  return (
    <section id="dawrah-terms" aria-labelledby="dawrah-terms-heading" className="scroll-mt-24 rounded-xl bg-brand-tint/60 p-6 sm:p-8 print:hidden">
      <h2 id="dawrah-terms-heading" className="flex items-center gap-2 font-heading text-xl font-semibold text-primary">
        <HugeiconsIcon icon={SecurityCheckIcon} size={22} className="shrink-0" />
        {dawrahDataTerms.heading}
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">{dawrahDataTerms.intro}</p>
      <dl className="mt-5 grid gap-5 sm:grid-cols-2">
        {dawrahDataTerms.sections.map((section) => (
          <div key={section.title}>
            <dt className="font-medium text-primary">{section.title}</dt>
            <dd className="mt-1 text-sm leading-relaxed text-muted-foreground">{section.body}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 border-t border-primary/10 pt-4 text-sm text-muted-foreground">
        Read the full{" "}
        <Link href="/privacy" className="font-medium text-primary underline-offset-4 hover:underline">
          privacy policy
        </Link>{" "}
        for your rights under the Nigeria Data Protection Act 2023.
      </p>
    </section>
  );
}
