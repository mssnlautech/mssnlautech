"use client"; // Error boundaries must be Client Components

import { ErrorState } from "@/components/site/error-state";

// Renders inside the portal layout, so the sidebar and bottom bar stay usable.
export default function PortalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <ErrorState error={error} retry={retry} home={{ href: "/portal", label: "Go to dashboard" }} className="py-12" />;
}
