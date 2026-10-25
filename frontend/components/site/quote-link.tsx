import { HugeiconsIcon } from "@hugeicons/react";
import { WhatsappIcon } from "@hugeicons/core-free-icons";
import { buttonVariants } from "@/components/ui/button";
import { QUOTE_LABEL, quoteLink } from "@/lib/content/rentals";
import { cn } from "@/lib/utils";

/**
 * "Request a quote on WhatsApp", opening a chat with the request typed in. Every one on a page
 * reads the same, so `subject` (e.g. "gas cookers") tells screen-reader users which is which.
 */
export function QuoteLink({
  quoteName,
  subject,
  variant = "button",
  tone = "light",
  className,
}: {
  quoteName: string;
  subject: string;
  /** "button": the lime button. "link": a text link, for item rows. */
  variant?: "button" | "link";
  /** "dark" when placed on deep green. */
  tone?: "light" | "dark";
  className?: string;
}) {
  return (
    <a
      href={quoteLink(quoteName)}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        variant === "button"
          ? cn(buttonVariants({ size: "lg" }), "h-11 bg-brand-lime px-5 text-base text-brand-deep hover:bg-brand-neon")
          : cn(
              "inline-flex items-center gap-1.5 rounded-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              tone === "dark" ? "text-brand-lime" : "text-primary",
            ),
        className,
      )}
    >
      <HugeiconsIcon icon={WhatsappIcon} size={variant === "button" ? 20 : 16} data-icon="inline-start" />
      {QUOTE_LABEL}
      <span className="sr-only">
        {" "}
        for {subject} (opens in a new tab)
      </span>
    </a>
  );
}
