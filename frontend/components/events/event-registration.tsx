"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api/client";

// Register button on an event page. The page itself is static and public, so the member's
// registration is fetched from the browser: GET /api/events/:slug answers 401 when signed out
// and 404 until the event has been published for ticketing.

type EventInfo = {
  event: { seatsLeft: number | null; registrationOpen: boolean };
  ticket: { code: string; status: string } | null;
};

type State =
  | { kind: "loading" }
  | { kind: "signed-out" }
  /** Not published for ticketing, or the service is down: keep the page's own text. */
  | { kind: "offline" }
  | { kind: "ready"; info: EventInfo };

export function EventRegistration({ slug, fallback }: { slug: string; fallback: React.ReactNode }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const path = `/api/events/${encodeURIComponent(slug)}` as const;

  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<EventInfo>(path, { signal: controller.signal }).then((res) => {
      if (controller.signal.aborted) return;
      if (res.ok) setState({ kind: "ready", info: res.data });
      else setState({ kind: res.error.status === 401 ? "signed-out" : "offline" });
    });
    return () => controller.abort();
  }, [path]);

  async function register() {
    if (state.kind !== "ready" || busy) return;
    setBusy(true);
    setError(null);
    const res = await apiRequest<{ ticket: { code: string; status: string } }>(`${path}/registration`, { method: "POST" });
    setBusy(false);
    if (res.ok) setState({ kind: "ready", info: { ...state.info, ticket: res.data.ticket } });
    else setError(res.error.message);
  }

  if (state.kind === "loading") return <p className="mt-2 text-sm text-white/60">Checking registration…</p>;
  if (state.kind === "offline") return <>{fallback}</>;
  if (state.kind === "signed-out") {
    return (
      <>
        <p className="mt-2 text-sm text-white/80">Sign in to register and get a QR ticket for entry.</p>
        <Link
          href="/login?next=/portal/tickets"
          className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-lg bg-brand-lime text-base font-medium text-brand-deep hover:bg-brand-lime/90"
        >
          Sign in to register
        </Link>
      </>
    );
  }

  const { event, ticket } = state.info;
  if (ticket) {
    return (
      <>
        <p className="mt-2 text-sm text-white/80">You&apos;re registered. Your QR ticket was emailed to you and is in your portal.</p>
        <Link
          href={`/portal/tickets/${encodeURIComponent(ticket.code)}`}
          className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-lg bg-brand-lime text-base font-medium text-brand-deep hover:bg-brand-lime/90"
        >
          Show my ticket
        </Link>
      </>
    );
  }
  if (!event.registrationOpen) return <p className="mt-2 text-sm text-white/80">Registration has closed.</p>;
  if (event.seatsLeft === 0) return <p className="mt-2 text-sm text-white/80">This event is full.</p>;
  return (
    <>
      <p className="mt-2 text-sm text-white/80">
        Register to get a QR ticket for entry.
        {event.seatsLeft !== null && ` ${event.seatsLeft} ${event.seatsLeft === 1 ? "seat" : "seats"} left.`}
      </p>
      <Button size="lg" onClick={() => void register()} disabled={busy} className="mt-4 h-11 w-full bg-brand-lime text-base text-brand-deep hover:bg-brand-lime/90">
        {busy ? "Registering…" : "Register"}
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-white">
          {error}
        </p>
      )}
    </>
  );
}
