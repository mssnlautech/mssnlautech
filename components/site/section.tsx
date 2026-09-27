import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";

export function Section({
  id,
  eyebrow,
  title,
  link,
  className,
  children,
}: {
  id?: string;
  eyebrow?: string;
  title: string;
  link?: { href: string; label: string };
  className?: string;
  children: React.ReactNode;
}) {
  const headingId = id ? `${id}-heading` : undefined;
  return (
    <section id={id} aria-labelledby={headingId} className={cn("mx-auto max-w-6xl scroll-mt-16 px-4 py-14 sm:py-20", className)}>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          {eyebrow && <p className="text-sm font-medium uppercase tracking-widest text-brand-green">{eyebrow}</p>}
          <h2 id={headingId} className="mt-1 font-heading text-3xl font-semibold text-primary sm:text-4xl">
            {title}
          </h2>
        </div>
        {link && (
          <Link href={link.href} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            {link.label}
            <HugeiconsIcon icon={ArrowRight01Icon} size={16} />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
