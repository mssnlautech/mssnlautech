"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { MenuTwoLineIcon, MultiplicationSignIcon } from "@hugeicons/core-free-icons";
import { buttonVariants } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Logo } from "@/components/site/logo";
import { features } from "@/lib/features";
import { mainNav } from "@/lib/site";
import { cn } from "@/lib/utils";

// Round outlined icon button shared by the menu and close controls (matches the hero arrows).
/** The lime "Member portal" button, or a non-clickable "Coming soon" version until the portal launches. */
function PortalButton({ className, onNavigate }: { className?: string; onNavigate?: () => void }) {
  const base = cn(buttonVariants({ size: "lg" }), "bg-brand-lime px-4 text-brand-deep", className);
  if (!features.memberPortal) {
    return (
      <span aria-disabled="true" className={cn(base, "cursor-default gap-2 hover:bg-brand-lime")}>
        Member portal
        <span className="rounded-full bg-brand-deep px-2 py-0.5 text-[11px] font-semibold text-brand-lime">Coming soon</span>
      </span>
    );
  }
  return (
    <Link href="/login" onClick={onNavigate} className={cn(base, "hover:bg-brand-neon")}>
      Member portal
    </Link>
  );
}

const roundButton =
  "grid size-10 place-items-center rounded-full border border-white/30 text-white transition hover:border-brand-lime hover:bg-white/10 hover:text-brand-lime focus-visible:outline-2 focus-visible:outline-brand-lime";

export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <header className="sticky top-0 z-40 bg-primary text-primary-foreground">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
        <Logo tone="light" preload className="h-10" />

        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex items-center gap-1">
            {mainNav.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={isActive(item.href) ? "page" : undefined}
                  className={cn(
                    "rounded-md px-3 py-2 text-sm font-medium transition hover:bg-white/10",
                    isActive(item.href) ? "text-brand-neon" : "text-white/85",
                  )}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-2">
          <PortalButton className="hidden sm:inline-flex" />

          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger
              className={cn(roundButton, "lg:hidden")}
              aria-label="Open menu"
            >
              <HugeiconsIcon icon={MenuTwoLineIcon} size={20} strokeWidth={1.8} />
            </SheetTrigger>
            <SheetContent side="right" showCloseButton={false} className="border-white/10 bg-primary text-primary-foreground">
              {/* Same height and padding as the header, so the close button sits where the menu button was */}
              <SheetHeader className="h-16 flex-row items-center justify-between px-4 py-0">
                <SheetTitle className="font-heading text-lg text-white">Menu</SheetTitle>
                <SheetClose className={roundButton} aria-label="Close menu">
                  <HugeiconsIcon icon={MultiplicationSignIcon} size={20} strokeWidth={1.8} />
                </SheetClose>
              </SheetHeader>
              <nav aria-label="Main" className="px-4">
                <ul className="space-y-1">
                  {/* Home only in the drawer; on desktop the logo does this job. */}
                  {[{ href: "/", label: "Home" }, ...mainNav].map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={() => setOpen(false)}
                        aria-current={isActive(item.href) ? "page" : undefined}
                        className={cn(
                          "block rounded-md px-3 py-3 text-base font-medium hover:bg-white/10",
                          isActive(item.href) && "text-brand-neon",
                        )}
                      >
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
                <PortalButton className="mt-6 w-full" onNavigate={() => setOpen(false)} />
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
