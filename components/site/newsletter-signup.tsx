"use client";

import { useActionState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { CheckmarkCircle02Icon } from "@hugeicons/core-free-icons";
import { subscribeToNewsletter, type NewsletterState } from "@/lib/newsletter/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const initialState: NewsletterState = { status: "idle" };

/** Footer email strip. `enabled` is false until the newsletter service is configured. */
export function NewsletterSignup({ enabled }: { enabled: boolean }) {
  const [state, action, pending] = useActionState(subscribeToNewsletter, initialState);
  const error = state.status === "error" ? state.message : undefined;

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
      <div>
        <p className="font-heading text-lg font-semibold text-white">Subscribe to our newsletter</p>
        <p className="mt-1 text-sm">Programmes, events and MSSN Press updates, straight to your inbox.</p>
      </div>

      {state.status === "success" ? (
        <p role="status" className="flex items-center gap-2 text-sm font-medium text-brand-lime">
          <HugeiconsIcon icon={CheckmarkCircle02Icon} size={20} className="shrink-0" />
          {state.message}
        </p>
      ) : (
        <form action={action} className="w-full lg:max-w-md">
          <div className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor="newsletter-email" className="sr-only">
              Email address
            </label>
            <Input
              id="newsletter-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@example.com"
              defaultValue={state.email}
              required
              disabled={!enabled}
              aria-invalid={!!error || undefined}
              aria-describedby={error ? "newsletter-error" : undefined}
              className="h-11 border-white/20 bg-white/10 px-3 text-base text-white placeholder:text-white/50 md:text-base"
            />
            <Button
              type="submit"
              disabled={!enabled || pending}
              className="h-11 shrink-0 bg-brand-lime px-5 text-base font-semibold text-brand-deep hover:bg-brand-neon"
            >
              {!enabled ? "Coming soon" : pending ? "Subscribing…" : "Subscribe"}
            </Button>
          </div>
          {error && (
            <p id="newsletter-error" role="alert" className="mt-2 text-sm text-red-300">
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
