import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HeroBackdrop } from "@/components/site/hero-backdrop";
import { QuoteLink } from "@/components/site/quote-link";
import { buttonVariants } from "@/components/ui/button";
import { rentalIcons } from "@/lib/content/rental-icons";
import { generalQuoteName, rentalCategories, rentalsCta } from "@/lib/content/rentals";
import { cn } from "@/lib/utils";

/** Event rentals band for the home page, in the same style as the hostel band. */
export function RentalsCta({ className }: { className?: string }) {
  return (
    <section
      aria-labelledby="rentals-cta-heading"
      className={cn("relative isolate overflow-hidden rounded-2xl bg-brand-deep p-8 text-white sm:p-12", className)}
    >
      <HeroBackdrop size="card" />
      <p className="text-sm font-medium uppercase tracking-widest text-brand-lime">{rentalsCta.eyebrow}</p>
      <h2 id="rentals-cta-heading" className="mt-1 max-w-2xl font-heading text-3xl font-semibold sm:text-4xl">
        {rentalsCta.title}
      </h2>
      <p className="mt-4 max-w-2xl text-lg text-white/80">{rentalsCta.body}</p>

      <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {rentalCategories.map((c) => (
          <li key={c.slug} className="flex items-center gap-2 text-white/90">
            <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/10 text-brand-lime">
              <HugeiconsIcon icon={rentalIcons[c.icon]} size={20} strokeWidth={1.8} />
            </span>
            {c.name}
          </li>
        ))}
      </ul>

      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
        <Link
          href={rentalsCta.action.href}
          className={cn(buttonVariants({ size: "lg" }), "h-11 bg-brand-lime px-6 text-base text-brand-deep hover:bg-brand-neon")}
        >
          {rentalsCta.action.label}
          <HugeiconsIcon icon={ArrowRight01Icon} data-icon="inline-end" />
        </Link>
        <QuoteLink variant="link" tone="dark" quoteName={generalQuoteName} subject="event rentals" />
      </div>
    </section>
  );
}
