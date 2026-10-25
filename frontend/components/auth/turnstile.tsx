"use client";

import Script from "next/script";
import { useCallback, useEffect, useImperativeHandle, useRef } from "react";

// Cloudflare Turnstile (managed mode), loaded from Cloudflare's own script. The site key is public;
// the secret lives only on the backend. Tokens work once and expire after about 5 minutes, so
// forms call reset() after every submit, success or failure. Contract: backend/docs/auth-api.md §2.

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

  const render = useCallback(() => {
    if (!turnstileSiteKey || !container.current || !window.turnstile || widgetId.current !== undefined) return;
    widgetId.current = window.turnstile.render(container.current, { sitekey: turnstileSiteKey, theme, action });
  }, [theme, action]);

  useImperativeHandle(
    ref,
    () => ({
      token: () => (widgetId.current === undefined ? undefined : window.turnstile?.getResponse(widgetId.current) || undefined),
      reset: () => {
        if (widgetId.current !== undefined) window.turnstile?.reset(widgetId.current);
      },
    }),
    [],
  );

  // The script may already be loaded by another form on the page, or from an earlier visit.
  useEffect(() => {
    render();
    return () => {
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
    </>
  );
}
