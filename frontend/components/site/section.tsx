import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";

export function Section({
  id,
  eyebrow,
  title,
  link,
  tone = "light",
  className,
  children,
}: {
  id?: string;
  eyebrow?: string;
  title: string;
  link?: { href: string; label: string };
  /** "dark" for sections placed on a deep-green background. */
  tone?: "light" | "dark";
  className?: string;
  children: React.ReactNode;
}) {
  const headingId = id ? `${id}-heading` : undefined;
  return (
    <section id={id} aria-labelledby={headingId} className={cn("mx-auto max-w-6xl scroll-mt-16 px-4 py-14 sm:py-20", className)}>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          {eyebrow && (
            <p className={cn("text-sm font-medium uppercase tracking-widest", tone === "dark" ? "text-brand-lime" : "text-brand-green")}>{eyebrow}</p>
          )}
          <h2 id={headingId} className={cn("mt-1 font-heading text-3xl font-semibold sm:text-4xl", tone === "dark" ? "text-white" : "text-primary")}>
            {title}
          </h2>
        </div>
        {link && (
          <Link href={link.href} className={cn("inline-flex items-center gap-1 text-sm font-medium hover:underline", tone === "dark" ? "text-brand-lime" : "text-primary")}>
            {link.label}
            <HugeiconsIcon icon={ArrowRight01Icon} size={16} />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
