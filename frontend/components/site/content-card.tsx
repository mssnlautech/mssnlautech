import Image from "next/image";
import Link from "next/link";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Media =
  | { kind: "image"; src: string; alt: string }
  | { kind: "icon"; icon: IconSvgElement }
  // Stands in for a photo until one is supplied. "lime" suits cards shown on deep green.
  | { kind: "placeholder"; icon: IconSvgElement; tone?: "deep" | "lime" };

const aspectClass = { wide: "aspect-16/10", square: "aspect-square", photo: "aspect-3/2" } as const;

/**
 * The one card used for Programs, Directorates, Executives and News, so no section
 * grows its own card style.
 */
export function ContentCard({
  media,
  eyebrow,
  title,
  description,
  href,
  meta,
  mediaAspect = "wide",
  titleAs,
  children,
  className,
}: {
  media?: Media;
  eyebrow?: string;
  title: string;
  description?: string;
  href?: string;
  meta?: React.ReactNode;
  /** "square" suits portraits (executive headshots); "photo" (3:2) suits press artwork. */
  mediaAspect?: "wide" | "square" | "photo";
  /** Makes the title a real heading, for cards listed under a section heading. */
  titleAs?: "h2" | "h3";
  children?: React.ReactNode;
  className?: string;
}) {
  const titleContent = href ? (
    <Link href={href} className="after:absolute after:inset-0 hover:underline">
      {title}
    </Link>
  ) : (
    title
  );
  const Heading = titleAs;
  return (
    <Card
      className={cn(
        "relative h-full gap-4 py-5 shadow-xs transition",
        href && "hover:shadow-md hover:ring-primary/30",
        media && media.kind !== "icon" && "pt-0",
        className,
      )}
    >
      {media?.kind === "image" && (
        <div className={cn("relative", aspectClass[mediaAspect])}>
          <Image src={media.src} alt={media.alt} fill className="object-cover" sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" />
        </div>
      )}
      {media?.kind === "placeholder" && (
        <div aria-hidden className={cn(
            "grid place-items-center",
            media.tone === "lime" ? "bg-brand-lime text-brand-deep" : "bg-brand-deep text-brand-lime", aspectClass[mediaAspect])}>
          <HugeiconsIcon icon={media.icon} size={40} strokeWidth={1.5} />
        </div>
      )}

      <CardHeader className="px-5">
        {media?.kind === "icon" && (
          <span aria-hidden className="mb-2 grid size-11 place-items-center rounded-lg bg-brand-tint text-primary">
            <HugeiconsIcon icon={media.icon} size={22} strokeWidth={1.8} />
          </span>
        )}
        {eyebrow && <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{eyebrow}</p>}
        <CardTitle className="text-lg font-semibold text-primary">
          {Heading ? <Heading>{titleContent}</Heading> : titleContent}
        </CardTitle>
        {description && <CardDescription className="text-sm leading-relaxed">{description}</CardDescription>}
      </CardHeader>

      {children && <CardContent className="px-5">{children}</CardContent>}
      {meta && <CardContent className="mt-auto px-5 text-xs text-muted-foreground">{meta}</CardContent>}
    </Card>
  );
}
