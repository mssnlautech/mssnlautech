import { NextResponse, type NextRequest } from "next/server";
import { CLIENT_IP_HEADER, PATHNAME_HEADER, backendBaseUrl, backendRequestHeaders, lastForwardedFor } from "@/lib/backend-headers";

// Forwards the browser's /api/* calls to the backend (BACKEND_URL), adding the shared proxy
// secret. The browser only ever talks to this site, so the session cookie stays host-only and
// no CORS is involved. Request cookies and Origin pass through as they are, and the backend's
// response, Set-Cookie included, comes back unchanged.
//
// The visitor's address is derived here, once, from the LAST X-Forwarded-For entry (the one
// Netlify appends, or the only one Caddy sets on the AWS server; see lib/backend-headers.ts) and
// handed on as CLIENT_IP_HEADER, a request header server components and route handlers read. A
// client-sent CLIENT_IP_HEADER is always deleted.
//
// It also tells auth and organizer pages which page was asked for (PATHNAME_HEADER), so a
// signed-out visitor can be sent back there after signing in.
//
// The matcher must cover every path whose server code calls the backend: /api/*, /portal/*,
// /organizer/* and the auth pages that check the session. Server code anywhere else gets no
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

export const config = {
  matcher: ["/api/:path*", "/portal/:path*", "/organizer/:path*", "/login", "/register", "/forgot-password", "/reset-password"],
};
