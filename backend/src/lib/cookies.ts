import type { CookieSerializeOptions } from "@fastify/cookie";

/**
 * Baseline for every cookie the API sets (session cookies in the auth task):
 * httpOnly so scripts cannot read it, SameSite=Lax so it is not sent on cross-site
 * POSTs, Secure in production. Browsers accept Secure cookies on http://localhost in
 * Chrome and Firefox but not Safari, hence the production-only switch.
 */
export function cookieDefaults(isProduction: boolean): CookieSerializeOptions {
  return { httpOnly: true, secure: isProduction, sameSite: "lax", path: "/" };
}
