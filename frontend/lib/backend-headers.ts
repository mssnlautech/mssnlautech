// Headers for requests the site makes to the backend on a visitor's behalf: proxy.ts for the
// browser's /api/* calls, and lib/auth/session.ts for server components. No Next imports, so
// it can be unit tested on its own.

/** The backend refuses every request without this header (backend/docs/production-checklist.md §3). */
export const PROXY_SECRET_HEADER = "x-mssn-proxy-secret";

/**
 * Set by proxy.ts on /portal/* requests: the path asked for, so the portal layout can send a
 * signed-out visitor back there after sign-in. Overwritten on every request; only ever used as a
 * redirect target after lib/auth/session.ts safeNextPath() has checked it.
 */
export const PATHNAME_HEADER = "x-mssn-pathname";

/**
 * The visitor's address, as Vercel reports it: Vercel's edge overwrites any forwarding headers a
 * client sends and puts the client address in x-real-ip. Only under `next dev` (no Vercel in
 * front) is the first X-Forwarded-For entry used instead; anywhere else that header could have
 * been written by the visitor.
 */
export function clientAddress(incoming: Headers, { development = false } = {}): string | undefined {
  const real = incoming.get("x-real-ip")?.trim();
  if (real) return real;
  if (!development) return undefined;
  const first = incoming.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first || undefined;
}

/**
 * The headers to send upstream: the incoming ones (Cookie, Origin, Content-Type and so on pass
 * through untouched), with any client-sent proxy secret replaced by ours and X-Forwarded-For
 * reduced to exactly one address, so the chain the backend sees starts with the real client.
 * With no secret (local development only) the client-sent one is still removed. Without a
 * trustworthy address X-Forwarded-For is dropped: the backend then counts the caller (Vercel),
 * which is coarse but cannot be forged.
 */
export function backendRequestHeaders(incoming: Headers, secret: string | undefined, { development = false } = {}): Headers {
  const headers = new Headers(incoming);
  headers.delete(PROXY_SECRET_HEADER);
  if (secret) headers.set(PROXY_SECRET_HEADER, secret);

  const client = clientAddress(incoming, { development });
  if (client) headers.set("x-forwarded-for", client);
  else headers.delete("x-forwarded-for");
  // Not used by the backend, and nothing a visitor should be able to steer.
  headers.delete("x-real-ip");
  headers.delete(PATHNAME_HEADER);
  return headers;
}

/** The backend's base URL, or null when it is not configured. Must be an absolute http(s) URL. */
export function backendBaseUrl(value: string | undefined): URL | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}
