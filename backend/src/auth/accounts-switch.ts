import type { FastifyReply, FastifyRequest } from "fastify";

/** The only /api/auth route that stays reachable while member accounts are switched off. */
const ALWAYS_OPEN = new Set(["/api/auth/sign-out"]);

/** True for every route path under /api/auth except sign-out, including routes added later. */
export function isMemberAccountPath(routePath: string) {
  return (routePath === "/api/auth" || routePath.startsWith("/api/auth/")) && !ALWAYS_OPEN.has(routePath);
}

/**
 * MEMBER_ACCOUNTS_ENABLED off: every /api/auth route except sign-out answers the standard 404, so
 * nobody can sign up, confirm, sign in or reset a password, and routes added later are closed too.
 * Runs before the rate limiter, the Origin check and every handler, so a refused request writes no
 * rows, sends no email and never calls Turnstile.
 */
export function createAccountsSwitch(enabled: boolean) {
  return async function accountsSwitch(request: FastifyRequest, reply: FastifyReply) {
    if (enabled) return;
    // Judged by the route the request matched, so any spelling that reaches a route is caught. A
    // request that matched no route is already on its way to the standard 404 handler.
    const routePath = request.routeOptions.url;
    if (routePath === undefined || !isMemberAccountPath(routePath)) return;
    return reply.callNotFound();
  };
}
