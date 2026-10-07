"use client"; // Error boundaries must be Client Components

import "./globals.css";

// Last resort when the root layout itself fails. It replaces the whole document, so it
// can't rely on the site header, fonts or other components; keep it self-contained.
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh items-center justify-center bg-background p-4 text-center antialiased">
        <title>Something went wrong · MSSN LAUTECH</title>
        <div className="max-w-md">
          <h1 className="text-3xl font-semibold text-primary">Something went wrong</h1>
          <p className="mt-3 text-muted-foreground">The site failed to load. Please check your connection and try again.</p>
          <button
            type="button"
            onClick={() => retry()}
            className="mt-8 h-11 rounded-lg bg-primary px-6 text-base font-medium text-primary-foreground hover:bg-primary/90"
          >
            Try again
          </button>
          {error.digest && <p className="mt-8 font-mono text-xs text-muted-foreground">{error.digest}</p>}
        </div>
      </body>
    </html>
  );
}
