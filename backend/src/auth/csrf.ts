import type { FastifyReply, FastifyRequest } from "fastify";
import { AppError } from "../lib/errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

declare module "fastify" {
  interface FastifyContextConfig {
    /** For machine callers with no browser Origin (e.g. a payment webhook, which must verify a signature instead). */
    skipOriginCheck?: boolean;
  }
}

/**
 * CSRF defence for cookie auth: any state-changing request must carry an Origin header that
 * exactly matches TRUSTED_ORIGINS. A missing Origin is refused, not waved through. Browsers
 * always send Origin on cross-origin POST/PUT/PATCH/DELETE and same-origin fetches, so
 * legitimate use is unaffected, and a forged cross-site request cannot choose its Origin.
 */
export function createOriginGuard(trusted: readonly string[]) {
  const allowed = new Set(trusted);
  return async function originGuard(request: FastifyRequest, _reply: FastifyReply) {
    if (SAFE_METHODS.has(request.method)) return;
    if (request.routeOptions.config.skipOriginCheck === true) return;
    const origin = request.headers.origin;
    if (typeof origin !== "string" || !allowed.has(origin)) {
      throw new AppError(403, "invalid_origin", "This request was blocked.");
    }
  };
}
