import Link from "next/link";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="flex flex-1 items-center">
        <div className="mx-auto max-w-xl px-4 py-24 text-center">
          <p className="font-heading text-6xl font-semibold text-brand-green">404</p>
          <h1 className="mt-4 font-heading text-3xl font-semibold text-primary">Page not found</h1>
          <p className="mt-3 text-muted-foreground">The page you are looking for does not exist or has moved.</p>
          <Link href="/" className={cn(buttonVariants({ size: "lg" }), "mt-8 h-11 px-6 text-base")}>
            Back to home
          </Link>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
