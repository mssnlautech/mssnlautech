import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";

/** Header the frontend's /api proxy puts the shared secret in. */
export const PROXY_SECRET_HEADER = "x-mssn-proxy-secret";

/**
 * Paths served without the secret: Render's health check, and Paystack's webhook, which calls
 * Render directly and is believed only for its HMAC signature (routes/payments.ts).
 */
export const PAYSTACK_WEBHOOK_PATH = "/api/payments/paystack/webhook";
const OPEN_PATHS = new Set(["/health", PAYSTACK_WEBHOOK_PATH]);

declare module "fastify" {
  interface FastifyRequest {
    /**
     * The client address for rate limits, the audit hash and Turnstile. It is the X-Forwarded-For
     * entry chosen by TRUST_PROXY only once the request has proven it came through our proxy;
     * before that (or on the open health path) it is the TCP peer. Use this, never `request.ip`.
     */
    readonly clientIp: string;
  }
}

const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();

/**
 * Constant-time comparison. Both sides are hashed first, so the buffers handed to
 * timingSafeEqual always have the same length and the secret's length is not revealed either.
 */
export function proxySecretMatches(expected: Buffer, presented: string | string[] | undefined) {
  if (typeof presented !== "string" || presented.length === 0) return false;
  return timingSafeEqual(expected, digest(presented));
}

/** Why a request's proxy secret was refused. Logged; never anything about the values themselves. */
export type ProxySecretRefusal = "missing" | "mismatch" | "repeated";

/** How many times the header appears in the raw request. Node joins repeats into one string in `headers`. */
function headerCount(rawHeaders: readonly string[], name: string) {
  let count = 0;
  for (let i = 0; i < rawHeaders.length; i += 2) {
    if (rawHeaders[i]!.toLowerCase() === name) count += 1;
  }
  return count;
}

/** Null when the request carries exactly one header with the right value, otherwise the reason. */
export function proxySecretRefusal(
  expected: Buffer,
  rawHeaders: readonly string[],
  presented: string | string[] | undefined,
): ProxySecretRefusal | null {
  const count = headerCount(rawHeaders, PROXY_SECRET_HEADER);
  if (count > 1 || Array.isArray(presented)) return "repeated";
  if (presented === undefined) return "missing";
  return proxySecretMatches(expected, presented) ? null : "mismatch";
}

/**
 * Requests that passed the check (or every request when no secret is configured). Keyed by the
 * raw request object and private to this module, so no handler can mark a request as trusted.
 */
const verified = new WeakSet<object>();

/** Getter for `request.clientIp`, installed with `app.decorateRequest("clientIp", { getter })`. */
export function clientIpGetter(this: FastifyRequest) {
  return verified.has(this.raw) ? this.ip : (this.raw.socket.remoteAddress ?? "");
}

/**
 * The backend has a public URL, so anyone can skip the frontend and send their own
 * X-Forwarded-For. This onRequest hook makes the shared secret the condition for both being
 * served and being believed about the client address. With no secret configured (development
 * and test only; env validation requires it in production) every request is treated as coming
 * from the proxy.
 *
 * Added before the rate limiter, so the limiter keys on the address decided here.
 */
export function createProxyGuard(secret: string | undefined) {
  const expected = secret === undefined ? null : digest(secret);

  return async function proxyGuard(request: FastifyRequest, reply: FastifyReply) {
    const path = request.url.split("?")[0]!;
    // Every other path needs the secret, /api/* and unknown paths alike, so a path that slips past
    // a prefix check (odd encodings, double slashes) is still covered.
    if (OPEN_PATHS.has(path)) return;
    if (expected === null) {
      verified.add(request.raw);
      return;
    }
    const reason = proxySecretRefusal(expected, request.raw.rawHeaders, request.headers[PROXY_SECRET_HEADER]);
    if (reason !== null) {
      request.log.warn({ path, reason }, "request without a valid proxy secret refused");
      return reply.code(403).send({ error: { code: "forbidden", message: "This request was blocked." }, requestId: request.id });
    }
    verified.add(request.raw);
    // For checking TRUST_PROXY after a deploy (LOG_LEVEL=debug); see docs/production-checklist.md.
    request.log.debug({ clientIp: request.clientIp }, "proxy secret accepted");
  };
}
