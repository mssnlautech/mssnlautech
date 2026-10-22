import type { Metadata } from "next";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon, Call02Icon, Mail01Icon, WhatsappIcon } from "@hugeicons/core-free-icons";
import { ContentCard } from "@/components/site/content-card";
import { HeroBackdrop } from "@/components/site/hero-backdrop";
import { JsonLd } from "@/components/site/json-ld";
import { PageHero } from "@/components/site/page-hero";
import { QuoteLink } from "@/components/site/quote-link";
import { Section } from "@/components/site/section";
import { rentalIcons } from "@/lib/content/rental-icons";
import {
  NO_AVAILABILITY_NOTE,
  filledRentalTerms,
  generalQuoteName,
  rentalCategories,
  rentalFaqs,
  rentalSteps,
  rentalsContact,
  rentalsPage,
  rentalsWhatsApp,
  type RentalCategory,
} from "@/lib/content/rentals";
import { formatLocalNumber, whatsAppLink } from "@/lib/whatsapp";

export const metadata: Metadata = {
  title: "Event rentals",
  description:
    "Rent tents, chairs, decoration materials and cooking materials (gas cookers, pots, utensils) from MSSN LAUTECH. Request a quote on WhatsApp.",
  alternates: { canonical: "/rentals" },
};

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: rentalFaqs.map((item) => ({
    "@type": "Question",
    name: item.q,
    acceptedAnswer: { "@type": "Answer", text: item.a },
  })),
};

export default function RentalsPage() {
  const terms = filledRentalTerms();

  return (
    <>
      <JsonLd data={faqJsonLd} />
      <PageHero eyebrow={rentalsPage.eyebrow} title={rentalsPage.title} description={rentalsPage.intro}>
        <QuoteLink quoteName={generalQuoteName} subject="event rentals" className="mt-8" />
      </PageHero>

      <Section id="what-you-can-rent" eyebrow="What we offer" title="What you can rent">
        <div className="grid gap-5 sm:grid-cols-2">
          {rentalCategories.map((c) => (
            <RentalCard key={c.slug} category={c} />
          ))}
        </div>
      </Section>

      <div className="bg-brand-tint">
        <Section id="how-it-works" eyebrow="Requesting" title="How it works">
          <ol className="grid gap-5 sm:grid-cols-3">
            {rentalSteps.map((step, i) => (
              <li key={step.title} className="rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10">
                <span aria-hidden className="grid size-9 place-items-center rounded-full bg-brand-deep font-heading text-base font-semibold text-brand-lime">
                  {i + 1}
                </span>
                <h3 className="mt-4 font-heading text-lg font-semibold text-primary">{step.title}</h3>
                <p className="mt-1 leading-relaxed text-muted-foreground">{step.body}</p>
              </li>
            ))}
          </ol>
        </Section>
      </div>

      {/* Hidden until the executives replace the placeholders in lib/content/rentals.ts. */}
      {terms.length > 0 && (
        <Section id="terms" eyebrow="Before you book" title="Rental terms" className="pb-0">
          <dl className="grid gap-5 sm:grid-cols-3">
            {terms.map((t) => (
              <div key={t.id} className="rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10">
                <dt className="font-heading text-lg font-semibold text-primary">{t.title}</dt>
                <dd className="mt-1 leading-relaxed text-muted-foreground">{t.body}</dd>
              </div>
            ))}
          </dl>
        </Section>
      )}

      <Section id="questions" eyebrow="Questions" title="Rentals FAQ" className="max-w-3xl">
        {/* Native <details>, as on the FAQ page: no JavaScript, light on low-end phones. */}
        <div className="divide-y divide-border rounded-xl bg-card shadow-xs ring-1 ring-foreground/10">
          {rentalFaqs.map((item) => (
            <details key={item.q} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-medium text-foreground hover:text-primary focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                {item.q}
                <HugeiconsIcon icon={ArrowDown01Icon} size={18} className="shrink-0 text-brand-green transition group-open:rotate-180" />
              </summary>
              <p className="px-5 pb-5 leading-relaxed text-muted-foreground">{item.a}</p>
            </details>
          ))}
        </div>

        <section aria-labelledby="rentals-contact-heading" className="relative isolate mt-12 overflow-hidden rounded-2xl bg-brand-deep p-8 text-white">
          <HeroBackdrop size="card" />
          <h2 id="rentals-contact-heading" className="font-heading text-2xl font-semibold">
            Ready to book?
          </h2>
          <p className="mt-2 text-white/80">Send us a quote request on WhatsApp and we will get back to you.</p>
          <ul className="mt-5 space-y-2 text-sm text-white/85">
            <li className="flex items-center gap-2">
              <HugeiconsIcon icon={WhatsappIcon} size={18} className="shrink-0 text-brand-lime" />
              <span>
                WhatsApp:{" "}
                <a
                  href={whatsAppLink(rentalsWhatsApp, "Assalamu alaikum, I have a question about MSSN LAUTECH rentals.")}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-sm underline-offset-2 hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-brand-lime"
                >
                  {formatLocalNumber(rentalsWhatsApp)}
                  <span className="sr-only"> (opens WhatsApp in a new tab)</span>
                </a>
              </span>
            </li>
            {rentalsContact.phone && (
              <li className="flex items-center gap-2">
                <HugeiconsIcon icon={Call02Icon} size={18} className="shrink-0 text-brand-lime" />
                <a href={`tel:${rentalsContact.phone.replace(/\s/g, "")}`} className="rounded-sm hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-brand-lime">
                  Call {rentalsContact.phone}
                </a>
              </li>
            )}
            {rentalsContact.email && (
              <li className="flex items-center gap-2">
                <HugeiconsIcon icon={Mail01Icon} size={18} className="shrink-0 text-brand-lime" />
                <a href={`mailto:${rentalsContact.email}`} className="rounded-sm hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-brand-lime">
                  {rentalsContact.email}
                </a>
              </li>
            )}
          </ul>
          <QuoteLink quoteName={generalQuoteName} subject="event rentals" className="mt-6" />
        </section>
      </Section>
    </>
  );
}

function RentalCard({ category: c }: { category: RentalCategory }) {
  const single = c.items.length === 1 ? c.items[0] : undefined;
  return (
    <ContentCard
      titleAs="h3"
      media={c.photo ? { kind: "image", ...c.photo } : { kind: "placeholder", icon: rentalIcons[c.icon] }}
      title={c.name}
      description={c.summary}
    >
      {single ? (
        <p className="text-sm text-muted-foreground">{single.availability || NO_AVAILABILITY_NOTE}</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg ring-1 ring-foreground/10">
          {c.items.map((item) => (
            <li key={item.name} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
              <div>
                <p className="font-medium text-foreground">{item.name}</p>
                <p className="text-sm text-muted-foreground">{item.availability || NO_AVAILABILITY_NOTE}</p>
              </div>
              <QuoteLink variant="link" quoteName={item.quoteName} subject={item.name.toLowerCase()} className="text-sm" />
            </li>
          ))}
        </ul>
      )}
      <QuoteLink quoteName={c.quoteName} subject={c.name.toLowerCase()} className="mt-5 w-full sm:w-auto" />
    </ContentCard>
  );
}
