"use client";

import { useEffect } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon } from "@hugeicons/core-free-icons";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Fallback shown by error.tsx boundaries: explains, offers a retry and a way out. */
export function ErrorState({
  error,
  retry,
  home = { href: "/", label: "Back to home" },
  className,
}: {
  error: Error & { digest?: string };
  retry: () => void;
  home?: { href: string; label: string };
  className?: string;
}) {
  useEffect(() => {
    // TODO: send to an error reporting service once one is chosen.
    console.error(error);
  }, [error]);

  return (
    <div role="alert" className={cn("mx-auto max-w-xl px-4 py-20 text-center", className)}>
      <span aria-hidden className="mx-auto grid size-16 place-items-center rounded-full bg-brand-tint text-primary">
        <HugeiconsIcon icon={Alert02Icon} size={30} />
      </span>
      <h1 className="mt-6 font-heading text-3xl font-semibold text-primary">Something went wrong</h1>
      <p className="mt-3 text-muted-foreground">
        This page didn&apos;t load properly. It may be a weak connection or a problem on our side. Please try again.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button size="lg" onClick={() => retry()} className="h-11 px-6 text-base">
          Try again
        </Button>
        <Link href={home.href} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-11 px-6 text-base")}>
          {home.label}
        </Link>
      </div>
      {error.digest && (
        <p className="mt-8 text-xs text-muted-foreground">
          If this keeps happening, share this code with the ICT team: <span className="font-mono">{error.digest}</span>
        </p>
      )}
    </div>
  );
}
