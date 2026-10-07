import { Skeleton } from "@/components/ui/skeleton";

// Generic portal skeleton: page title, a row of tiles and two panels. It sits inside the
// portal layout, so the sidebar and header stay put while the page loads.
export default function PortalLoading() {
  return (
    <div role="status" aria-label="Loading">
      <Skeleton className="h-8 w-56 max-w-full" />
      <Skeleton className="mt-3 h-4 w-80 max-w-full" />

      <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="mt-4 h-7 w-16" />
            <Skeleton className="mt-3 h-3 w-24" />
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {[2, 1].map((span, i) => (
          <div key={i} className={span === 2 ? "rounded-xl bg-card p-5 ring-1 ring-foreground/10 lg:col-span-2" : "rounded-xl bg-card p-5 ring-1 ring-foreground/10"}>
            <Skeleton className="h-5 w-36" />
            <div className="mt-5 space-y-4">
              {Array.from({ length: 3 }, (_, j) => (
                <div key={j} className="flex items-center gap-4">
                  <Skeleton className="size-12 shrink-0 rounded-lg" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}
