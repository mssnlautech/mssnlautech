// Headers for requests the site makes to the backend on a visitor's behalf: proxy.ts for the
// browser's /api/* calls, and lib/auth/session.ts for server components. No Next or Node imports
// (proxy.ts may run in Netlify's edge runtime), so it can be unit tested on its own.
//
// Where the visitor's address comes from on Netlify (measured with forged headers):
// - x-real-ip and client-ip arrive exactly as the client sent them. Never trusted.
// - x-nf-client-connection-ip is absent in proxy.ts, and in route handlers it is a Netlify
//   internal hop, not the visitor. Not used.
// - In proxy.ts, X-Forwarded-For is "<whatever the client sent>, <real client address>": Netlify
//   appends the real address as the LAST entry. Everything to its left is client-controlled.
// - Further in (route handlers, server components) Netlify appends more internal hops, so
//   counting from the right is not stable there. That is why proxy.ts derives the address once
//   and hands it on in CLIENT_IP_HEADER, and everything else reads only that header.
// If the domain is ever put behind Cloudflare's proxy, the last entry becomes Cloudflare's address
// and this must be revisited.

/** The backend refuses every request without this header. */
export const PROXY_SECRET_HEADER = "x-mssn-proxy-secret";

/**
 * Set by proxy.ts on /portal/* requests: the path asked for, so the portal layout can send a
 * signed-out visitor back there after sign-in. Overwritten on every request; only ever used as a
 * redirect target after lib/auth/session.ts safeNextPath() has checked it.
 */
export const PATHNAME_HEADER = "x-mssn-pathname";

/**
 * Set by proxy.ts on every request it handles: the visitor's address as derived by
 * lastForwardedFor(). A value the client sent itself is always deleted first. The only source of
 * the client address for server code.
 */
export const CLIENT_IP_HEADER = "x-mssn-client-ip";

/** Longer than any honest X-Forwarded-For; anything bigger is refused outright. */
const MAX_FORWARDED_FOR_LENGTH = 2048;
/** The longest textual IPv6 address (with an embedded IPv4 tail) is 45 characters. */
const MAX_ADDRESS_LENGTH = 45;

const IPV4_OCTET = "(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";
const IPV4 = new RegExp(`^${IPV4_OCTET}(?:\\.${IPV4_OCTET}){3}$`);
const IPV6_GROUP = /^[0-9a-fA-F]{1,4}$/;

/** Dotted-quad IPv4, no leading zeros, every octet 0-255. */
export function isIPv4(value: string): boolean {
  return value.length <= 15 && IPV4.test(value);
}

/**
 * Textual IPv6 (RFC 4291 §2.2): eight groups of 1-4 hex digits, at most one "::", optionally an
 * IPv4 address as the last 32 bits. No zone ids, brackets or ports.
 */
export function isIPv6(value: string): boolean {
  if (value.length < 2 || value.length > MAX_ADDRESS_LENGTH) return false;
  const halves = value.split("::");
  if (halves.length > 2) return false;
  const split = (part: string) => (part === "" ? [] : part.split(":"));
  const groups = [...split(halves[0]!), ...(halves.length === 2 ? split(halves[1]!) : [])];

  let count = 0;
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i]!;
    if (group.includes(".")) {
      // An embedded IPv4 address may only be the very end of the text.
      if (i !== groups.length - 1 || !value.endsWith(group) || !isIPv4(group)) return false;
      count += 2;
    } else if (IPV6_GROUP.test(group)) {
      count += 1;
    } else {
      return false;
    }
  }
  // "::" stands for at least one group of zeros.
  return halves.length === 2 ? count <= 7 : count === 8;
}

export function isIpAddress(value: string): boolean {
  return isIPv4(value) || isIPv6(value);
}

/**
 * The visitor's address from X-Forwarded-For as Netlify delivers it to proxy.ts: the LAST entry,
 * which Netlify appends. Entries to its left are ignored, whatever they say. Undefined when the
 * header is missing, oversized, or its last entry is not a well-formed address (no falling back
 * to an earlier entry: those are the client's).
 */
export function lastForwardedFor(value: string | null | undefined): string | undefined {
  if (!value || value.length > MAX_FORWARDED_FOR_LENGTH) return undefined;
  const entries = value.split(",");
  const last = entries[entries.length - 1]!.trim();
  return isIpAddress(last) ? last : undefined;
}

/**
 * The visitor's address for server code: only ever CLIENT_IP_HEADER, which proxy.ts set. Under
 * `next dev` alone, if it is missing, the first X-Forwarded-For entry is used (there is
 * no hosting proxy in front locally). Undefined means "unknown": callers outside development must
 * then fail closed and not call the backend.
 */
export function clientAddress(incoming: Headers, { development = false } = {}): string | undefined {
  const derived = incoming.get(CLIENT_IP_HEADER)?.trim();
  if (derived && isIpAddress(derived)) return derived;
  if (!development) return undefined;
  const first = incoming.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first && isIpAddress(first) ? first : undefined;
}

/** Client-controlled forwarding and internal headers that never go upstream as they arrived. */
const DROPPED_UPSTREAM = ["x-forwarded-for", "x-real-ip", "client-ip", "forwarded", "x-nf-client-connection-ip", CLIENT_IP_HEADER, PATHNAME_HEADER];

/**
 * The headers to send upstream: the incoming ones (Cookie, Origin, Content-Type and so on pass
 * through untouched), with any client-sent proxy secret replaced by ours, every client-sent
 * forwarding header removed, and X-Forwarded-For set to exactly the one derived address.
 * With no secret (local development only) the client-sent one is still removed.
 *
 * Null when the visitor's address is unknown outside development: the caller must not call the
 * backend then, or every such visitor would share the caller's rate-limit bucket.
 */
export function backendRequestHeaders(incoming: Headers, secret: string | undefined, { development = false } = {}): Headers | null {
  const client = clientAddress(incoming, { development });
  if (!client && !development) return null;

  const headers = new Headers(incoming);
  headers.delete(PROXY_SECRET_HEADER);
  if (secret) headers.set(PROXY_SECRET_HEADER, secret);
  for (const name of DROPPED_UPSTREAM) headers.delete(name);
  if (client) headers.set("x-forwarded-for", client);
  return headers;
}

/**
 * The backend's account routes: everything under /api/auth except sign-out. While the member
 * portal is switched off, proxy.ts answers these with 404 itself and never forwards them.
 */
export function isMemberAccountApiPath(pathname: string): boolean {
  return (pathname === "/api/auth" || pathname.startsWith("/api/auth/")) && pathname !== "/api/auth/sign-out";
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
