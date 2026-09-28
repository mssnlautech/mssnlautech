"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft01Icon, Logout01Icon, MenuTwoLineIcon, MultiplicationSignIcon } from "@hugeicons/core-free-icons";
import { Logo } from "@/components/site/logo";
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { comingSoonNav, mobileNav, portalHref, portalNav } from "@/lib/portal/nav";
import { cn } from "@/lib/utils";

function useIsActive() {
  const pathname = usePathname();
  return (slug: string) => (slug ? pathname.startsWith(portalHref(slug)) : pathname === "/portal");
}

/** Nav links, "Coming next" and the member footer. Shared by the desktop sidebar and the mobile drawer. */
function SidebarContents({
  memberName,
  memberMeta,
  onNavigate,
}: {
  memberName: string;
  memberMeta: string;
  /** Called when a link is followed, so the drawer can close. */
  onNavigate?: () => void;
}) {
  const isActive = useIsActive();

  return (
    <>
      {/* Still scrolls on short screens, just without a visible scrollbar. */}
      <nav
        aria-label="Member portal"
        className="flex-1 overflow-y-auto px-3 py-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <ul className="space-y-1">
          {portalNav.map((item) => {
            const active = isActive(item.slug);
            return (
              <li key={item.label}>
                <Link
                  href={portalHref(item.slug)}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition",
                    active ? "bg-sidebar-primary text-sidebar-primary-foreground" : "text-white/80 hover:bg-sidebar-accent hover:text-white",
                  )}
                >
                  <HugeiconsIcon icon={item.icon} size={20} />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>

        <p className="mt-8 px-3 text-xs font-medium uppercase tracking-wider text-white/50">Coming next</p>
        <ul className="mt-2 space-y-1">
          {comingSoonNav.map((item) => (
            <li key={item.label} className="flex items-center gap-3 px-3 py-2 text-sm text-white/45">
              <HugeiconsIcon icon={item.icon} size={20} />
              {item.label}
            </li>
          ))}
        </ul>
      </nav>

      <div className="border-t border-sidebar-border p-4">
        <p className="truncate text-sm font-medium">{memberName}</p>
        <p className="truncate text-xs text-white/60">{memberMeta}</p>
        {/* TODO(auth): make this a sign-out action. */}
        <Link href="/login" onClick={onNavigate} className="mt-3 inline-flex items-center gap-2 text-sm text-white/75 hover:text-brand-lime">
          <HugeiconsIcon icon={Logout01Icon} size={18} />
          Sign out
        </Link>
      </div>
    </>
  );
}

/** Desktop sidebar (lg and up). */
export function PortalSidebar({ memberName, memberMeta }: { memberName: string; memberMeta: string }) {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-sidebar text-sidebar-foreground lg:flex">
      <div className="flex h-16 items-center px-5">
        <Logo tone="light" className="h-9" />
      </div>
      <SidebarContents memberName={memberName} memberMeta={memberMeta} />
    </aside>
  );
}

/** Menu button (below lg) that opens the full sidebar as a drawer, so every section is reachable on phones. */
export function PortalMobileMenu({ memberName, memberMeta }: { memberName: string; memberMeta: string }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label="Open portal menu"
        className="-ml-2 grid size-10 place-items-center rounded-full text-primary transition hover:bg-brand-tint focus-visible:outline-2 focus-visible:outline-ring lg:hidden"
      >
        <HugeiconsIcon icon={MenuTwoLineIcon} size={22} strokeWidth={1.8} />
      </SheetTrigger>
      <SheetContent
        side="left"
        showCloseButton={false}
        className="gap-0 border-sidebar-border bg-sidebar text-sidebar-foreground data-[side=left]:w-72"
      >
        <SheetHeader className="h-16 flex-row items-center justify-between px-5 py-0">
          <SheetTitle className="sr-only">Portal menu</SheetTitle>
          <Logo tone="light" className="h-9" />
          <SheetClose
            aria-label="Close menu"
            className="grid size-10 place-items-center rounded-full border border-white/30 text-white transition hover:border-brand-lime hover:text-brand-lime focus-visible:outline-2 focus-visible:outline-brand-lime"
          >
            <HugeiconsIcon icon={MultiplicationSignIcon} size={20} strokeWidth={1.8} />
          </SheetClose>
        </SheetHeader>
        <Link
          href="/"
          onClick={close}
          className="mx-3 inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-white/75 hover:bg-sidebar-accent hover:text-white"
        >
          <HugeiconsIcon icon={ArrowLeft01Icon} size={18} />
          Back to site
        </Link>
        <SidebarContents memberName={memberName} memberMeta={memberMeta} onNavigate={close} />
      </SheetContent>
    </Sheet>
  );
}

/** Bottom tab bar on phones and tablets. */
export function PortalBottomNav() {
  const isActive = useIsActive();

  return (
    <nav
      aria-label="Member portal"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {mobileNav.map((item) => {
          const active = isActive(item.slug);
          return (
            <li key={item.label}>
              <Link
                href={portalHref(item.slug)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition",
                  active ? "text-primary" : "text-muted-foreground hover:text-primary",
                )}
              >
                <span className={cn("grid h-7 w-12 place-items-center rounded-full transition", active && "bg-brand-tint")}>
                  <HugeiconsIcon icon={item.icon} size={20} strokeWidth={active ? 2 : 1.6} />
                </span>
                {item.shortLabel}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
