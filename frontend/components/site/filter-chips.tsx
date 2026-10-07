import Link from "next/link";
import { cn } from "@/lib/utils";

/** Category filter rendered as links, so filters are shareable URLs and work without JavaScript. */
export function FilterChips({
  label,
  options,
  activeHref,
}: {
  label: string;
  options: { href: string; label: string }[];
  activeHref: string;
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const active = o.href === activeHref;
        return (
          <Link
            key={o.href}
            href={o.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-full border px-4 py-1.5 text-sm font-medium transition",
              active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:border-primary/40 hover:text-primary",
            )}
          >
            {o.label}
          </Link>
        );
      })}
    </nav>
  );
}
