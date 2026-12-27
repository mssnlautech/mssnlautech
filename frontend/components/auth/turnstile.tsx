"use client";

import Script from "next/script";
import { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";

// Cloudflare Turnstile (managed mode), loaded from Cloudflare's own script. The site key is public;
// the secret lives only on the backend. Tokens work once and expire after about 5 minutes, so
// forms call reset() after every submit, success or failure.
//
// When the check fails (a VPN, an in-app browser, a wrong phone clock...), Turnstile on its own
// retries quietly for ever and the visitor only sees it spinning. Here it stops, says what
// happened with Cloudflare's error code, and offers a fresh check; a check still unfinished after
// SLOW_AFTER_MS gets the same offer.

type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId: string) => void;
  getResponse: (widgetId?: string) => string | undefined;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export type TurnstileHandle = {
  /** The current token, or undefined while the check is unfinished or expired. */
  token: () => string | undefined;
  /** A fresh check for the next attempt. */
  reset: () => void;
};

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const SLOW_AFTER_MS = 30_000;

type CheckState = { status: "checking" } | { status: "passed" } | { status: "slow" } | { status: "failed"; code: string };

export const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

export function Turnstile({
  ref,
  theme = "auto",
  action,
  className,
}: {
  ref?: React.Ref<TurnstileHandle>;
  theme?: "auto" | "light" | "dark";
  /** Shown in Cloudflare's analytics, e.g. "register". */
  action?: string;
  className?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | undefined>(undefined);
  const slowTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [check, setCheck] = useState<CheckState>({ status: "checking" });

  const watch = useCallback(() => {
    clearTimeout(slowTimer.current);
    setCheck((c) => (c.status === "checking" ? c : { status: "checking" }));
    slowTimer.current = setTimeout(() => setCheck((c) => (c.status === "checking" ? { status: "slow" } : c)), SLOW_AFTER_MS);
  }, []);

  const render = useCallback(() => {
    if (!turnstileSiteKey || !container.current || !window.turnstile || widgetId.current !== undefined) return;
    watch();
    widgetId.current = window.turnstile.render(container.current, {
      sitekey: turnstileSiteKey,
      theme,
      action,
      // Fills the form's width on phones (Cloudflare's minimum is 300px) instead of a fixed 300px box.
      size: "flexible",
      // Errors come to us instead of an endless silent retry.
      retry: "never",
      callback: () => {
        clearTimeout(slowTimer.current);
        setCheck({ status: "passed" });
      },
      "error-callback": (code: string) => {
        clearTimeout(slowTimer.current);
        setCheck({ status: "failed", code: String(code ?? "") });
        return true; // handled here: no retry loop
      },
      "timeout-callback": () => setCheck({ status: "failed", code: "timeout" }),
      "unsupported-callback": () => setCheck({ status: "failed", code: "unsupported" }),
      // Tokens expire after about 5 minutes; Cloudflare fetches a new one by itself.
      "expired-callback": () => watch(),
    });
  }, [theme, action, watch]);

  /** A brand-new check: the old widget goes and a new one renders. */
  const restart = useCallback(() => {
    if (widgetId.current !== undefined) window.turnstile?.remove(widgetId.current);
    widgetId.current = undefined;
    render();
  }, [render]);

  useImperativeHandle(
    ref,
    () => ({
      token: () => (widgetId.current === undefined ? undefined : window.turnstile?.getResponse(widgetId.current) || undefined),
      reset: () => {
        if (widgetId.current === undefined) return;
        watch();
        window.turnstile?.reset(widgetId.current);
      },
    }),
    [watch],
  );

  // The script may already be loaded by another form on the page, or from an earlier visit.
  useEffect(() => {
    render();
    return () => {
      clearTimeout(slowTimer.current);
      if (widgetId.current !== undefined) window.turnstile?.remove(widgetId.current);
      widgetId.current = undefined;
    };
  }, [render]);

  if (!turnstileSiteKey) {
    return (
      <p role="note" className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">
        The security check isn&apos;t set up on this site yet (NEXT_PUBLIC_TURNSTILE_SITE_KEY).
      </p>
    );
  }

  return (
    <>
      <Script src={SCRIPT_SRC} strategy="afterInteractive" onReady={render} />
      {/* Fixed height so the form doesn't jump when the widget appears. */}
      <div ref={container} className={className ?? "min-h-[65px]"} />
      {(check.status === "failed" || check.status === "slow") && (
        <div role="alert" className="mt-2 rounded-lg bg-amber-100 p-3 text-sm text-amber-950">
          <p className="font-medium">
            {check.status === "slow"
              ? "The security check is taking longer than it should."
              : `The security check didn't finish${check.code ? ` (code ${check.code})` : ""}.`}{" "}
            <button type="button" onClick={restart} className="font-semibold text-primary underline underline-offset-4">
              Start the check again
            </button>
          </p>
          <p className="mt-1">
            If it keeps happening: open this page in Chrome or Safari (not inside WhatsApp, Instagram or Opera Mini), turn off any VPN or
            data saver, and make sure your phone&apos;s date and time are set automatically.
          </p>
        </div>
      )}
    </>
  );
}
