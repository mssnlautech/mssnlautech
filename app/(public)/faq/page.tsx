import type { Metadata } from "next";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { PageHero } from "@/components/site/page-hero";
import { HeroBackdrop } from "@/components/site/hero-backdrop";
import { JsonLd } from "@/components/site/json-ld";
import { buttonVariants } from "@/components/ui/button";
import { faqGroups } from "@/lib/content/faq";
import { features } from "@/lib/features";
import { cn } from "@/lib/utils";

const topics = features.memberPortal ? "membership, the member portal, events and welfare" : "membership, events and welfare";

export const metadata: Metadata = {
  title: "FAQ",
  description: `Answers to common questions about ${topics} at MSSN LAUTECH.`,
  alternates: { canonical: "/faq" },
};

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqGroups.flatMap((g) =>
    g.items.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  ),
};

export default function FaqPage() {
  return (
    <>
      <JsonLd data={faqJsonLd} />
      <PageHero eyebrow="Help" title="Frequently asked questions" description={`${topics[0].toUpperCase()}${topics.slice(1)}.`} />

      <div className="mx-auto max-w-3xl px-4 py-14 sm:py-20">
        <nav aria-label="Topics" className="flex flex-wrap gap-2">
          {faqGroups.map((g) => (
            <a key={g.id} href={`#${g.id}`} className="rounded-full bg-brand-tint px-4 py-2 text-sm font-medium text-primary hover:underline">
              {g.title}
            </a>
          ))}
        </nav>

        {faqGroups.map((g) => (
          <section key={g.id} id={g.id} aria-labelledby={`${g.id}-heading`} className="mt-12 scroll-mt-24">
            <h2 id={`${g.id}-heading`} className="font-heading text-2xl font-semibold text-primary">
              {g.title}
            </h2>
            {/* Native <details>: works without JavaScript and is light on low-end phones. */}
            <div className="mt-4 divide-y divide-border rounded-xl bg-card shadow-xs ring-1 ring-foreground/10">
              {g.items.map((item) => (
                <details key={item.q} className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-medium text-foreground hover:text-primary focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                    {item.q}
                    <HugeiconsIcon icon={ArrowDown01Icon} size={18} className="shrink-0 text-brand-green transition group-open:rotate-180" />
                  </summary>
                  <p className="px-5 pb-5 leading-relaxed text-muted-foreground">{item.a}</p>
                </details>
              ))}
            </div>
          </section>
        ))}

        <section aria-labelledby="more-heading" className="relative isolate mt-14 overflow-hidden rounded-2xl bg-brand-deep p-8 text-white">
          <HeroBackdrop size="card" />
          <h2 id="more-heading" className="font-heading text-2xl font-semibold">
            Still have a question?
          </h2>
          <p className="mt-2 text-white/80">Reach the executive responsible for your question on the Executives page.</p>
          <Link href="/executives" className={cn(buttonVariants({ size: "lg" }), "mt-6 h-11 bg-brand-lime px-6 text-base text-brand-deep hover:bg-brand-neon")}>
            Contact an executive
          </Link>
        </section>
      </div>
    </>
  );
}
