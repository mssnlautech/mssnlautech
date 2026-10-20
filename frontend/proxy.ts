import { NextResponse, type NextRequest } from "next/server";
import { PATHNAME_HEADER, backendBaseUrl, backendRequestHeaders } from "@/lib/backend-headers";

// Forwards the browser's /api/* calls to the backend (BACKEND_URL), adding the shared proxy
// secret. The browser only ever talks to this site, so the session cookie stays host-only and
// no CORS is involved. Request cookies and Origin pass through as they are, and the backend's
// response, Set-Cookie included, comes back unchanged. Contract: backend/docs/auth-api.md §1.
//
// It also tells the portal layout which page was asked for (PATHNAME_HEADER), so a signed-out
// visitor can be sent back there after signing in. The coming-soon swap of "/" is a rewrite in
// next.config.ts and is not affected: this proxy only matches /api/* and /portal/*.

const unavailable = () =>
  NextResponse.json(
    { error: { code: "backend_unavailable", message: "This service isn't available right now. Please try again later." }, requestId: null },
    { status: 503 },
  );

export function proxy(request: NextRequest) {
  if (!request.nextUrl.pathname.startsWith("/api/")) {
    const headers = new Headers(request.headers);
    headers.set(PATHNAME_HEADER, request.nextUrl.pathname);
    return NextResponse.next({ request: { headers } });
  }

  const base = backendBaseUrl(process.env.BACKEND_URL);
  const secret = process.env.BACKEND_PROXY_SECRET || undefined;
  // In production (preview deployments included) never forward without the secret: the backend
  // would refuse it anyway, and this is how previews are kept off the production API.
  if (!base || (!secret && process.env.NODE_ENV === "production")) return unavailable();

  const target = new URL(request.nextUrl.pathname + request.nextUrl.search, base);
  const headers = backendRequestHeaders(request.headers, secret, { development: process.env.NODE_ENV === "development" });
  return NextResponse.rewrite(target, { request: { headers } });
}

export const config = { matcher: ["/api/:path*", "/portal/:path*"] };
