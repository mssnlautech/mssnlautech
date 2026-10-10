import { AppError } from "../lib/errors";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TIMEOUT_MS = 5_000;

/** Throws an AppError unless the token is valid. Resolves only on a confirmed pass. */
export type TurnstileVerifier = (token: string | undefined, ip: string | undefined) => Promise<void>;

/**
 * Server-side Cloudflare Turnstile check. Fails closed: a missing token, a rejected token, a
 * network error, a timeout or an unreadable reply all refuse the request.
 */
export function createTurnstileVerifier(secretKey: string, fetchImpl: typeof fetch = fetch): TurnstileVerifier {
  return async (token, ip) => {
    if (typeof token !== "string" || token.length === 0 || token.length > 2048) {
      throw new AppError(400, "captcha_failed", "Verification failed. Please try again.");
    }
    let body: unknown;
    try {
      const form = new URLSearchParams({ secret: secretKey, response: token });
      if (ip) form.set("remoteip", ip);
      const res = await fetchImpl(VERIFY_URL, { method: "POST", body: form, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error("turnstile http error");
      body = await res.json();
    } catch {
      throw new AppError(503, "captcha_unavailable", "We could not verify you right now. Please try again shortly.");
    }
    if (typeof body !== "object" || body === null || (body as { success?: unknown }).success !== true) {
      throw new AppError(400, "captcha_failed", "Verification failed. Please try again.");
    }
  };
}

/** Header the frontend sends the widget's token in. */
export const TURNSTILE_HEADER = "x-turnstile-token";
