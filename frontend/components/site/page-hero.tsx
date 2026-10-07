import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";
import { HeroBackdrop } from "@/components/site/hero-backdrop";

/** Deep-green title band used at the top of every inner page. */
export function PageHero({
  eyebrow,
  title,
  description,
  back,
  children,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  back?: { href: string; label: string };
  children?: React.ReactNode;
}) {
  return (
    <header className="relative isolate overflow-hidden bg-brand-deep text-white">
      <HeroBackdrop size="compact" />
      <div className="mx-auto max-w-6xl px-4 py-14 sm:py-20">
        {back && (
          <Link href={back.href} className="mb-6 inline-flex items-center gap-1 text-sm text-white/75 hover:text-white">
            <HugeiconsIcon icon={ArrowLeft01Icon} size={16} />
            {back.label}
          </Link>
        )}
        {eyebrow && <p className="text-sm font-medium uppercase tracking-widest text-brand-lime">{eyebrow}</p>}
        <h1 className="mt-2 max-w-3xl font-heading text-4xl font-semibold leading-tight sm:text-5xl">{title}</h1>
        {description && <p className="mt-4 max-w-2xl text-lg text-white/80">{description}</p>}
        {children}
      </div>
    </header>
  );
}
