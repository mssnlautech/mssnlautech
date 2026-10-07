import Link from "next/link";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";

export type TileStatus = { tone: "good" | "warning"; icon: IconSvgElement; label: string };

/** Headline number with a label and one line of context. Status always carries an icon and text. */
export function StatTile({
  label,
  icon,
  value,
  status,
  detail,
  action,
  labelAction,
}: {
  label: string;
  icon: IconSvgElement;
  value?: React.ReactNode;
  status?: TileStatus;
  detail?: string;
  action?: { href: string; label: string };
  /** Small control beside the label, e.g. the GPA eye toggle. */
  labelAction?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <HugeiconsIcon icon={icon} size={18} className="text-brand-green" />
          {label}
        </p>
        {labelAction}
      </div>

      {status ? (
        <p
          className={cn(
            "mt-3 inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 font-heading text-lg font-semibold",
            status.tone === "good" ? "bg-brand-tint text-primary" : "bg-amber-100 text-amber-900",
          )}
        >
          <HugeiconsIcon icon={status.icon} size={18} />
          {status.label}
        </p>
      ) : (
        <p className="mt-2 font-heading text-3xl font-semibold text-primary">{value}</p>
      )}

      {detail && <p className="mt-2 text-sm text-muted-foreground">{detail}</p>}

      {action && (
        <Link href={action.href} className="mt-auto inline-flex items-center gap-1 pt-3 text-sm font-medium text-primary hover:underline">
          {action.label}
          <HugeiconsIcon icon={ArrowRight01Icon} size={16} />
        </Link>
      )}
    </div>
  );
}
