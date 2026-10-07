"use client"; // Error boundaries must be Client Components

import { ErrorState } from "@/components/site/error-state";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";

// Catches errors outside the public site and portal (e.g. sign-in pages) and in their
// layouts. Adds the site chrome back, like not-found.tsx.
export default function RootError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <>
      <SiteHeader />
      <main className="flex flex-1 items-center">
        <ErrorState error={error} retry={retry} />
      </main>
      <SiteFooter />
    </>
  );
}
