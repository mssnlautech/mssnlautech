import { isDisposableEmailDomain } from "disposable-email-domains-js";
import { z } from "zod";

/**
 * Domains to block on top of the maintained list shipped by `disposable-email-domains-js`
 * (a mirror of github.com/disposable-email-domains/disposable-email-domains, refreshed by
 * updating the package). Add anything that slips through here, lower-case, no subdomains.
 */
export const EXTRA_BLOCKED_EMAIL_DOMAINS: readonly string[] = [];

const extraBlocked = new Set(EXTRA_BLOCKED_EMAIL_DOMAINS);

/** Lower-case and trim. Applied before every insert and lookup of an email. */
export const normaliseEmail = (email: string) => email.trim().toLowerCase();

/** True for blocked domains and for any subdomain of one (a@x.mailinator.com). */
export function isDisposableEmail(email: string) {
  const domain = normaliseEmail(email).split("@").pop() ?? "";
  const parts = domain.split(".");
  for (let i = 0; i < parts.length - 1; i++) {
    const candidate = parts.slice(i).join(".");
    if (extraBlocked.has(candidate) || isDisposableEmailDomain(candidate)) return true;
  }
  return false;
}

/** Any real mail provider is allowed (not just the school domain); disposable ones are not. */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Enter a valid email address.")
  .pipe(z.email("Enter a valid email address."))
  .refine((e) => !isDisposableEmail(e), "Use a permanent email address, not a temporary one.");

/** For sign-in, reset and resend: no disposable check (it would only reveal list membership). */
export const lookupEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Enter a valid email address.")
  .pipe(z.email("Enter a valid email address."));
