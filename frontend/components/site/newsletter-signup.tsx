"use client";

import { useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { CheckmarkCircle02Icon } from "@hugeicons/core-free-icons";
import { Turnstile, type TurnstileHandle } from "@/components/auth/turnstile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/api/client";
import { useFormSubmit } from "@/lib/auth/use-form-submit";

/**
 * Footer email strip: POST /api/newsletter/subscribe from the browser, which starts the backend's
 * double opt-in (a confirmation email; the address joins the list once its link is clicked). The answer is the same for every address, so whatever the backend says on
 * success is what we show. Contract: backend/docs/newsletter-api.md.
 *
 * `enabled` is false while the Turnstile site key is not configured.
 */
export function NewsletterSignup({ enabled }: { enabled: boolean }) {
  const turnstile = useRef<TurnstileHandle>(null);
  const { state, pending, run } = useFormSubmit();
  // Cloudflare's script loads only once someone starts on the form, not on every page view.
  const [started, setStarted] = useState(false);
  const error = state.status === "error" ? (state.fieldErrors?.email?.[0] ?? state.message) : undefined;

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run(async () => {
      const token = turnstile.current?.token();
      if (!token) return { status: "error", message: "Please complete the security check, then press Subscribe again." };
      const result = await apiRequest<{ status: string; message?: string }>("/api/newsletter/subscribe", {
        method: "POST",
        body: { email: String(data.get("email") ?? ""), website: String(data.get("website") ?? ""), turnstileToken: token },
      });
      // Tokens are single use: a fresh check for the next attempt, whatever happened.
      turnstile.current?.reset();
      if (result.ok) {
        return { status: "success", message: result.data.message ?? "Thanks! Check your inbox to confirm your subscription." };
      }
      return { status: "error", message: result.error.message, fieldErrors: result.error.fieldErrors };
    });
  }

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
      <div>
        <p className="font-heading text-lg font-semibold text-white">Subscribe to our newsletter</p>
        <p className="mt-1 text-sm">Programmes, events and MSSN Press updates, straight to your inbox.</p>
      </div>

      <div aria-live="polite" className="w-full lg:max-w-md">
        {state.status === "success" ? (
          <p role="status" className="flex items-center gap-2 text-sm font-medium text-brand-lime">
            <HugeiconsIcon icon={CheckmarkCircle02Icon} size={20} className="shrink-0" />
            {state.message}
          </p>
        ) : (
          <form onSubmit={onSubmit} noValidate>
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
                maxLength={254}
                required
                disabled={!enabled}
                onFocus={() => setStarted(true)}
                aria-invalid={!!error || undefined}
                aria-describedby={error ? "newsletter-error" : undefined}
                className="h-11 border-white/20 bg-white/10 px-3 text-base text-white placeholder:text-white/50 md:text-base"
              />
              <Button
                type="submit"
                disabled={!enabled || pending}
                onClick={() => setStarted(true)}
                className="h-11 shrink-0 bg-brand-lime px-5 text-base font-semibold text-brand-deep hover:bg-brand-neon"
              >
                {!enabled ? "Coming soon" : pending ? "Subscribing…" : "Subscribe"}
              </Button>
            </div>

            {/* Honeypot: people never see or fill this; naive bots do, and get a quiet success. */}
            <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
              <label htmlFor="newsletter-website">Leave this field empty</label>
              <input id="newsletter-website" name="website" type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
            </div>

            {enabled && started && <Turnstile ref={turnstile} theme="dark" action="newsletter" className="mt-3 min-h-[65px]" />}

            {error && (
              <p id="newsletter-error" role="alert" className="mt-2 text-sm text-red-300">
                {error}
              </p>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
