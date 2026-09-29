"use client"; // Error boundaries must be Client Components

import { ErrorState } from "@/components/site/error-state";

export default function PublicError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <ErrorState error={error} retry={retry} />;
}
