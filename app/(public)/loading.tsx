import { Skeleton } from "@/components/ui/skeleton";

// Mirrors the inner-page layout: deep-green title band, then a grid of cards.
export default function PublicLoading() {
  return (
    <div role="status" aria-label="Loading">
      <div className="bg-brand-deep">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:py-20">
          <Skeleton className="h-4 w-24 bg-white/15" />
          <Skeleton className="mt-4 h-10 w-80 max-w-full bg-white/15" />
          <Skeleton className="mt-4 h-5 w-md max-w-full bg-white/10" />
        </div>
      </div>
      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-14 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
            <Skeleton className="aspect-video rounded-none" />
            <div className="space-y-3 p-5">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          </div>
        ))}
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}
