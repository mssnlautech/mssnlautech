import { NextResponse, type NextRequest } from "next/server";
import { CLIENT_IP_HEADER, PATHNAME_HEADER, backendBaseUrl, backendRequestHeaders, lastForwardedFor } from "@/lib/backend-headers";
import { IP_TEST_HEADERS } from "@/lib/iptest";

// Forwards the browser's /api/* calls to the backend (BACKEND_URL), adding the shared proxy
// secret. The browser only ever talks to this site, so the session cookie stays host-only and
// no CORS is involved. Request cookies and Origin pass through as they are, and the backend's
// response, Set-Cookie included, comes back unchanged. Contract: backend/docs/auth-api.md §1.
//
// The visitor's address is derived here, once, from the LAST X-Forwarded-For entry (the one
// Netlify appends; see lib/backend-headers.ts) and handed on as CLIENT_IP_HEADER, a request header
// server components and route handlers read. A client-sent CLIENT_IP_HEADER is always deleted.
//
// It also tells the portal layout which page was asked for (PATHNAME_HEADER), so a signed-out
// visitor can be sent back there after signing in.
//
// The matcher must cover every path whose server code calls the backend: /api/*, /portal/* and
// the auth pages that check the session (/login, /register). Server code anywhere else gets no
// CLIENT_IP_HEADER, and lib/auth/session.ts then refuses to call the backend (fails closed).

const unavailable = () =>
  NextResponse.json(
    { error: { code: "backend_unavailable", message: "This service isn't available right now. Please try again later." }, requestId: null },
    { status: 503 },
  );

export function proxy(request: NextRequest) {
  const development = process.env.NODE_ENV === "development";
  const headers = new Headers(request.headers);
  headers.delete(CLIENT_IP_HEADER);
  const clientIp = lastForwardedFor(request.headers.get("x-forwarded-for"));
  if (clientIp) headers.set(CLIENT_IP_HEADER, clientIp);

  // ── TEMPORARY: DELETE BEFORE MERGE (Netlify IP-header probe) ──────────────────────────────
  // Only for the exact path /iptest: report what this proxy sees as x-debug-<header> response
  // headers, then let app/iptest/route.ts answer. Returns before any backend or secret logic, so
  // it works without BACKEND_PROXY_SECRET and changes nothing for /api/* or /portal/*.
  // x-debug-<header> is what the client's request arrived with; x-debug-derived-client-ip is what
  // this proxy derived and passes on as CLIENT_IP_HEADER, which the route handler then reports.
  if (request.nextUrl.pathname === "/iptest") {
    const response = NextResponse.next({ request: { headers } });
    for (const name of IP_TEST_HEADERS) response.headers.set(`x-debug-${name}`, request.headers.get(name) ?? "(absent)");
    response.headers.set("x-debug-derived-client-ip", clientIp ?? "(none)");
    response.headers.set("cache-control", "no-store");
    return response;
  }
  // ── END TEMPORARY ─────────────────────────────────────────────────────────────────────────

  if (!request.nextUrl.pathname.startsWith("/api/")) {
    headers.set(PATHNAME_HEADER, request.nextUrl.pathname);
    return NextResponse.next({ request: { headers } });
  }

  const base = backendBaseUrl(process.env.BACKEND_URL);
  const secret = process.env.BACKEND_PROXY_SECRET || undefined;
  // In production (preview deployments included) never forward without the secret: the backend
  // would refuse it anyway, and this is how previews are kept off the production API.
  if (!base || (!secret && process.env.NODE_ENV === "production")) return unavailable();

  // Unknown visitor address outside development: fail closed rather than let every such request
  // share one rate-limit bucket on the backend.
  const upstream = backendRequestHeaders(headers, secret, { development });
  if (!upstream) return unavailable();

  const target = new URL(request.nextUrl.pathname + request.nextUrl.search, base);
  return NextResponse.rewrite(target, { request: { headers: upstream } });
}

// TEMPORARY: "/iptest" is only for the Netlify IP-header probe above. DELETE BEFORE MERGE.
export const config = { matcher: ["/api/:path*", "/portal/:path*", "/login", "/register", "/iptest"] };
